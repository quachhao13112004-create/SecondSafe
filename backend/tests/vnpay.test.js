jest.mock('../src/modules/payments/transaction.model', () => ({ findById: jest.fn(), findOneAndUpdate: jest.fn() }));
jest.mock('../src/modules/payments/wallet.service', () => ({ incrementBalance: jest.fn(), createTransaction: jest.fn() }));

const crypto = require('node:crypto');
const Transaction = require('../src/modules/payments/transaction.model');
const walletService = require('../src/modules/payments/wallet.service');
const vnpayService = require('../src/modules/payments/vnpay.service');

const SECRET = 'unit-test-hash-secret';
const TX_ID = '507f1f77bcf86cd799439012';
const USER_ID = '507f1f77bcf86cd799439011';
const originalTimeZone = process.env.TZ;

function sign(params) {
  const query = Object.keys(params).sort()
    .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(String(params[key])).replace(/%20/g, '+')}`)
    .join('&');
  return crypto.createHmac('sha512', SECRET).update(Buffer.from(query, 'utf-8')).digest('hex');
}

function callback(overrides = {}) {
  const params = {
    vnp_Amount: '1000000', vnp_BankCode: 'NCB', vnp_ResponseCode: '00',
    vnp_TmnCode: 'TESTTMN', vnp_TransactionNo: '14000001', vnp_TxnRef: TX_ID, ...overrides
  };
  return { ...params, vnp_SecureHash: sign(params) };
}

function pendingTransaction(overrides = {}) {
  return {
    _id: TX_ID, userId: USER_ID, type: 'deposit', amount: 10000, status: 'pending',
    description: 'Nạp tiền vào ví', save: jest.fn().mockResolvedValue(undefined), ...overrides
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  process.env.VNPAY_TMN_CODE = 'TESTTMN';
  process.env.VNPAY_HASH_SECRET = SECRET;
  process.env.VNPAY_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
  process.env.VNPAY_RETURN_URL = 'https://backend.example/api/payments/vnpay/return';
});

afterEach(() => {
  jest.useRealTimers();
  if (originalTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalTimeZone;
});

describe('VNPay payment URL', () => {
  test.each(['UTC', 'America/Los_Angeles', 'Asia/Ho_Chi_Minh'])(
    'vnp_CreateDate is Vietnam time when the server runs in %s',
    async (timeZone) => {
      process.env.TZ = timeZone;
      jest.useFakeTimers({ now: new Date('2026-11-14T18:02:30Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
      walletService.createTransaction.mockResolvedValue({ _id: TX_ID });

      const { paymentUrl } = await vnpayService.createVNPayPayment(USER_ID, 10000, '127.0.0.1');

      expect(new URL(paymentUrl).searchParams.get('vnp_CreateDate')).toBe('20261115010230');
    }
  );

  test('builds a signed URL that the service itself accepts', async () => {
    walletService.createTransaction.mockResolvedValue({ _id: TX_ID });

    const { paymentUrl } = await vnpayService.createVNPayPayment(USER_ID, 10000, '127.0.0.1');
    const params = Object.fromEntries(new URL(paymentUrl).searchParams);

    expect(params.vnp_TmnCode).toBe('TESTTMN');
    expect(params.vnp_Amount).toBe('1000000');
    expect(params.vnp_ReturnUrl).toBe('https://backend.example/api/payments/vnpay/return');
    expect(vnpayService.verifyVNPaySignature(params)).toBe(true);
  });
});

describe('VNPay callback', () => {
  test('rejects a bad signature without touching the database', async () => {
    const result = await vnpayService.handleVNPayCallback({ ...callback(), vnp_Amount: '9900000' });
    expect(result).toMatchObject({ success: false, RspCode: '97' });
    expect(Transaction.findById).not.toHaveBeenCalled();
  });

  test('answers 01 for an unknown transaction', async () => {
    Transaction.findById.mockResolvedValue(null);
    expect(await vnpayService.handleVNPayCallback(callback())).toMatchObject({ success: false, RspCode: '01' });
  });

  test('fails the transaction when the amount differs and never credits', async () => {
    const tx = pendingTransaction({ amount: 50000 });
    Transaction.findById.mockResolvedValue(tx);

    const result = await vnpayService.handleVNPayCallback(callback());

    expect(result).toMatchObject({ success: false, RspCode: '04' });
    expect(tx.status).toBe('failed');
    expect(Transaction.findOneAndUpdate).not.toHaveBeenCalled();
    expect(walletService.incrementBalance).not.toHaveBeenCalled();
  });

  test('acknowledges an already completed transaction without a claim', async () => {
    Transaction.findById.mockResolvedValue(pendingTransaction({ status: 'completed' }));

    const result = await vnpayService.handleVNPayCallback(callback());

    expect(result).toMatchObject({ success: true, RspCode: '00' });
    expect(Transaction.findOneAndUpdate).not.toHaveBeenCalled();
    expect(walletService.incrementBalance).not.toHaveBeenCalled();
  });

  test('records a failed payment code without claiming or crediting', async () => {
    const tx = pendingTransaction();
    Transaction.findById.mockResolvedValue(tx);

    const result = await vnpayService.handleVNPayCallback(callback({ vnp_ResponseCode: '24' }));

    expect(result).toMatchObject({ success: false, RspCode: '24' });
    expect(tx.status).toBe('failed');
    expect(Transaction.findOneAndUpdate).not.toHaveBeenCalled();
    expect(walletService.incrementBalance).not.toHaveBeenCalled();
  });

  test('claims atomically and credits once on success', async () => {
    const tx = pendingTransaction();
    Transaction.findById.mockResolvedValue(tx);
    Transaction.findOneAndUpdate.mockResolvedValue(tx);

    const result = await vnpayService.handleVNPayCallback(callback());

    expect(result).toEqual({ success: true, message: 'Payment successful', RspCode: '00' });
    const [filter, update, options] = Transaction.findOneAndUpdate.mock.calls[0];
    expect(filter._id).toBe(TX_ID);
    expect(filter.status).toBe('pending');
    expect(filter.$or).toEqual([
      { 'metadata.ipnClaimedAt': { $exists: false } },
      { 'metadata.ipnClaimedAt': { $lt: expect.any(Date) } }
    ]);
    expect(update.$set['metadata.ipnClaimedAt']).toBeInstanceOf(Date);
    expect(options).toEqual({ new: true });
    expect(walletService.incrementBalance).toHaveBeenCalledTimes(1);
    expect(walletService.incrementBalance).toHaveBeenCalledWith(
      USER_ID, 10000, 'deposit', expect.stringContaining('14000001'),
      expect.objectContaining({ transactionId: TX_ID, bankCode: 'NCB' })
    );
  });

  test('two deliveries of the same callback credit the wallet only once', async () => {
    const tx = pendingTransaction();
    Transaction.findById.mockResolvedValue(tx);
    Transaction.findOneAndUpdate.mockResolvedValueOnce(tx).mockResolvedValueOnce(null);

    const results = await Promise.all([
      vnpayService.handleVNPayCallback(callback()),
      vnpayService.handleVNPayCallback(callback())
    ]);

    expect(walletService.incrementBalance).toHaveBeenCalledTimes(1);
    expect(results.every(result => result.success && result.RspCode === '00')).toBe(true);
  });

  test('a callback for a transaction that already failed never credits', async () => {
    Transaction.findById.mockResolvedValue(pendingTransaction({ status: 'failed' }));
    Transaction.findOneAndUpdate.mockResolvedValue(null);

    const result = await vnpayService.handleVNPayCallback(callback());

    expect(result).toMatchObject({ success: false, RspCode: '02' });
    expect(walletService.incrementBalance).not.toHaveBeenCalled();
  });

  test('a credit error marks the transaction failed and answers 99', async () => {
    const tx = pendingTransaction();
    Transaction.findById.mockResolvedValue(tx);
    Transaction.findOneAndUpdate.mockResolvedValue(tx);
    walletService.incrementBalance.mockRejectedValue(new Error('wallet unavailable'));

    const result = await vnpayService.handleVNPayCallback(callback());

    expect(result).toMatchObject({ success: false, RspCode: '99' });
    expect(tx.status).toBe('failed');
    expect(tx.failureReason).toBe('wallet unavailable');
  });
});

describe('VNPay browser return', () => {
  test('completes a pending payment through the same guarded path', async () => {
    const tx = pendingTransaction();
    Transaction.findById.mockResolvedValue(tx);
    Transaction.findOneAndUpdate.mockResolvedValue(tx);

    const result = await vnpayService.handleVNPayReturn(callback());

    expect(result).toMatchObject({ success: true, amount: 10000 });
    expect(walletService.incrementBalance).toHaveBeenCalledTimes(1);
  });

  test('the IPN and the browser return arriving together credit only once', async () => {
    const tx = pendingTransaction();
    Transaction.findById.mockResolvedValue(tx);
    Transaction.findOneAndUpdate.mockResolvedValueOnce(tx).mockResolvedValueOnce(null);

    const [ipn, back] = await Promise.all([
      vnpayService.handleVNPayCallback(callback()),
      vnpayService.handleVNPayReturn(callback())
    ]);

    expect(walletService.incrementBalance).toHaveBeenCalledTimes(1);
    expect(ipn.success).toBe(true);
    expect(back.success).toBe(true);
  });

  test('shows the failure message for a cancelled payment', async () => {
    Transaction.findById.mockResolvedValue(pendingTransaction());

    const result = await vnpayService.handleVNPayReturn(callback({ vnp_ResponseCode: '24' }));

    expect(result).toMatchObject({ success: false, responseCode: '24' });
    expect(walletService.incrementBalance).not.toHaveBeenCalled();
  });
});
