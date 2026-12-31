import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import PurchaseRequest from './PurchaseRequest';
import { createPurchaseRequest } from '../../services/order.service';
import { getProfile, updateProfile } from '../../services/user.service';
import locationService from '../../services/location.service';
import AppProviders from '../../ui/AppProviders';

jest.mock('../../services/order.service', () => ({
  createPurchaseRequest: jest.fn()
}));
jest.mock('../../services/user.service', () => ({ getProfile: jest.fn(), updateProfile: jest.fn() }));
jest.mock('../../services/location.service', () => ({
  __esModule: true,
  default: { getProvinceList: jest.fn(), getWardList: jest.fn() }
}));

const product = {
  _id: 'p1',
  title: 'Máy ảnh film cũ',
  price: 500000,
  images: [],
  seller: { fullName: 'Trần Thị Bích' }
};

const READY_PROFILE = {
  fullName: 'Nguyễn Văn An',
  phone: '0912345678',
  address: '10 Nguyễn Huệ, Phường Bến Nghé, Thành phố Hồ Chí Minh',
  specificAddress: '10 Nguyễn Huệ',
  location: { city: 'Thành phố Hồ Chí Minh', district: '', ward: 'Phường Bến Nghé', provinceCode: 79, districtCode: null, wardCode: 26743 }
};
const INCOMPLETE_PROFILE = { fullName: 'Nguyễn Văn An', phone: '0912345678', address: '', specificAddress: '', location: {} };

const PROVINCES = [{ code: 1, name: 'Thành phố Hà Nội' }, { code: 79, name: 'Thành phố Hồ Chí Minh' }];
const WARDS = [{ code: 26743, name: 'Phường Bến Nghé' }, { code: 26740, name: 'Phường Sài Gòn' }];

async function renderDialog(props = {}) {
  const handlers = { onClose: jest.fn(), onSuccess: jest.fn() };
  render(
    <AppProviders language="vi" themeMode="light">
      <PurchaseRequest product={product} {...handlers} {...props} />
    </AppProviders>
  );
  await screen.findByText('Thông tin nhận hàng');
  return handlers;
}

async function choose(name, option) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name }));
  fireEvent.click(await screen.findByText(option, { selector: '.ant-select-item-option-content' }));
}

beforeEach(() => {
  jest.clearAllMocks();
  createPurchaseRequest.mockResolvedValue({ success: true, data: { _id: 'order-1' } });
  getProfile.mockResolvedValue({ success: true, data: READY_PROFILE });
  updateProfile.mockResolvedValue({ success: true });
  locationService.getProvinceList.mockResolvedValue(PROVINCES);
  locationService.getWardList.mockResolvedValue(WARDS);
});

test('shows the listing, the seller and the total, with the message and price fields to fill in', async () => {
  await renderDialog();

  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('Gửi yêu cầu mua hàng', { selector: '.ant-modal-title' })).toBeInTheDocument();
  expect(within(dialog).getByRole('heading', { name: 'Máy ảnh film cũ' })).toBeInTheDocument();
  expect(within(dialog).getAllByText('500.000 VND', { selector: 'strong' })).toHaveLength(2);
  expect(within(dialog).getByText('Trần Thị Bích')).toBeInTheDocument();
  expect(within(dialog).getByText('0/500 ký tự')).toBeInTheDocument();
  expect(within(dialog).getByText('Giá tối thiểu: 500.000 VND')).toBeInTheDocument();
  expect(within(dialog).getByRole('spinbutton', { name: /Giá đề nghị/ })).toHaveValue('500000');
});

test('empty, short and undervalued requests are rejected with the same messages and send nothing', async () => {
  await renderDialog();

  fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));
  expect(await screen.findByText('Vui lòng nhập tin nhắn')).toBeInTheDocument();
  expect(createPurchaseRequest).not.toHaveBeenCalled();

  fireEvent.change(screen.getByRole('textbox', { name: /Tin nhắn cho người bán/ }), { target: { value: 'Ngắn' } });
  expect(screen.queryByText('Vui lòng nhập tin nhắn')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));
  expect(await screen.findByText('Tin nhắn phải có ít nhất 10 ký tự')).toBeInTheDocument();

  fireEvent.change(screen.getByRole('textbox', { name: /Tin nhắn cho người bán/ }), { target: { value: 'Tôi muốn mua máy này' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: /Giá đề nghị/ }), { target: { value: '400000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));
  expect(await screen.findByText('Giá đề nghị phải bằng hoặc cao hơn giá sản phẩm')).toBeInTheDocument();
  expect(createPurchaseRequest).not.toHaveBeenCalled();
});

test('a valid request sends the trimmed message and the offered price, then reports the result', async () => {
  const { onSuccess } = await renderDialog();

  fireEvent.change(screen.getByRole('textbox', { name: /Tin nhắn cho người bán/ }), { target: { value: '  Tôi muốn mua máy này  ' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: /Giá đề nghị/ }), { target: { value: '550000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));

  await waitFor(() => expect(createPurchaseRequest).toHaveBeenCalledWith({
    listingId: 'p1',
    message: 'Tôi muốn mua máy này',
    agreedPrice: 550000
  }));
  await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ success: true, data: { _id: 'order-1' } }, { isQuickBuy: false }));
  expect(updateProfile).not.toHaveBeenCalled();
});

test('a quick purchase hides the fields and confirms at the listed price', async () => {
  const { onSuccess } = await renderDialog({ isQuickBuy: true });

  expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: /Tin nhắn/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mua ngay' }));

  await waitFor(() => expect(createPurchaseRequest).toHaveBeenCalledWith({
    listingId: 'p1',
    message: 'Mua ngay',
    agreedPrice: 500000
  }));
  await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(expect.anything(), { isQuickBuy: true }));
});

test('a failed request shows the reason and keeps the dialog open to try again', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  createPurchaseRequest.mockRejectedValue(new Error('Sản phẩm đã có người đặt'));
  const { onSuccess } = await renderDialog({ isQuickBuy: true });

  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mua ngay' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Sản phẩm đã có người đặt');
  expect(onSuccess).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Xác nhận mua ngay' })).toBeEnabled());
  consoleError.mockRestore();
});

test('cancel closes the dialog without sending anything', async () => {
  const { onClose } = await renderDialog();

  fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(createPurchaseRequest).not.toHaveBeenCalled();
});

describe('shipping details', () => {
  test('a buyer who already has them sees a summary and is not asked again', async () => {
    await renderDialog({ isQuickBuy: true });

    expect(screen.getByText('Nguyễn Văn An · 0912345678')).toBeInTheDocument();
    expect(screen.getByText('10 Nguyễn Huệ, Phường Bến Nghé, Thành phố Hồ Chí Minh')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Tỉnh/Thành phố' })).not.toBeInTheDocument();
  });

  test('the saved details can be changed in place and reverted', async () => {
    await renderDialog({ isQuickBuy: true });

    fireEvent.click(screen.getByRole('button', { name: 'Thay đổi' }));
    expect(await screen.findByRole('combobox', { name: 'Tỉnh/Thành phố' })).toBeInTheDocument();
    expect(screen.getByLabelText('Số điện thoại')).toHaveValue('0912345678');

    fireEvent.click(screen.getByRole('button', { name: 'Dùng địa chỉ đã lưu' }));
    expect(screen.queryByRole('combobox', { name: 'Tỉnh/Thành phố' })).not.toBeInTheDocument();
  });

  test('a buyer without them is asked right here instead of getting an error, and nothing is sent until it is valid', async () => {
    getProfile.mockResolvedValue({ success: true, data: { ...INCOMPLETE_PROFILE, phone: '' } });
    await renderDialog({ isQuickBuy: true });

    expect(await screen.findByRole('combobox', { name: 'Tỉnh/Thành phố' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mua ngay' }));

    expect(await screen.findByText('Số điện thoại phải bắt đầu bằng 0 và có 10-11 chữ số')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng chọn Tỉnh/Thành phố, Phường/Xã và nhập số nhà, tên đường')).toBeInTheDocument();
    expect(updateProfile).not.toHaveBeenCalled();
    expect(createPurchaseRequest).not.toHaveBeenCalled();
  });

  test('the details are saved to the profile and then the purchase goes through', async () => {
    getProfile.mockResolvedValue({ success: true, data: INCOMPLETE_PROFILE });
    const { onSuccess } = await renderDialog({ isQuickBuy: true });

    fireEvent.change(await screen.findByLabelText('Số điện thoại'), { target: { value: ' 0987654321 ' } });
    await choose('Tỉnh/Thành phố', 'Thành phố Hồ Chí Minh');
    await choose('Phường/Xã', 'Phường Bến Nghé');
    fireEvent.change(screen.getByLabelText('Số nhà, tên đường'), { target: { value: ' 10 Nguyễn Huệ ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mua ngay' }));

    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({
      fullName: 'Nguyễn Văn An',
      phone: '0987654321',
      specificAddress: '10 Nguyễn Huệ',
      location: { city: 'Thành phố Hồ Chí Minh', district: '', ward: 'Phường Bến Nghé', provinceCode: 79, districtCode: null, wardCode: 26743 }
    }));
    await waitFor(() => expect(createPurchaseRequest).toHaveBeenCalledTimes(1));
    expect(updateProfile.mock.invocationCallOrder[0]).toBeLessThan(createPurchaseRequest.mock.invocationCallOrder[0]);
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  test('if the profile cannot be saved the reason is shown and no request is sent', async () => {
    getProfile.mockResolvedValue({ success: true, data: INCOMPLETE_PROFILE });
    updateProfile.mockRejectedValue({ response: { data: { message: 'Số điện thoại đã được sử dụng.' } } });
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    await renderDialog({ isQuickBuy: true });

    fireEvent.change(await screen.findByLabelText('Số điện thoại'), { target: { value: '0987654321' } });
    await choose('Tỉnh/Thành phố', 'Thành phố Hồ Chí Minh');
    await choose('Phường/Xã', 'Phường Bến Nghé');
    fireEvent.change(screen.getByLabelText('Số nhà, tên đường'), { target: { value: '10 Nguyễn Huệ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mua ngay' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Số điện thoại đã được sử dụng.');
    expect(createPurchaseRequest).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  test('when the profile cannot be loaded the dialog still works and leaves the check to the server', async () => {
    getProfile.mockRejectedValue(new Error('network'));
    render(
      <AppProviders language="vi" themeMode="light">
        <PurchaseRequest product={product} isQuickBuy onClose={jest.fn()} onSuccess={jest.fn()} />
      </AppProviders>
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'Xác nhận mua ngay' })).toBeEnabled());
    expect(screen.queryByText('Thông tin nhận hàng')).not.toBeInTheDocument();
  });
});
