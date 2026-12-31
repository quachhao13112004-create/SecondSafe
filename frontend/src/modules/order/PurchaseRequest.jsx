import React, { useState, useEffect } from 'react';
import { createPurchaseRequest } from '../../services/order.service';
import { getProfile, updateProfile } from '../../services/user.service';
import AddressFields from '../../components/AddressFields';
import { PHONE_PATTERN, composeAddress, fullAddressOf, hasShippingInfo, isAddressComplete } from '../../utils/address';
import { getImageUrl } from '../../utils/imageHelper';
import './PurchaseRequest.css';
import { Alert, Button, Flex, Form, Input, InputNumber, Modal, Typography } from 'antd';
import { Check, PaperPlaneTilt } from '@phosphor-icons/react';

const formatPrice = (price) => new Intl.NumberFormat('vi-VN').format(price);

const PurchaseRequest = ({ product, onClose, onSuccess, isQuickBuy = false }) => {
  const [formData, setFormData] = useState({
    message: isQuickBuy ? 'Mua ngay' : '',
    agreedPrice: product?.price || 0
  });
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [profile, setProfile] = useState(null);
  const [profileReady, setProfileReady] = useState(false);
  const [editingShipping, setEditingShipping] = useState(false);
  const [shipping, setShipping] = useState({ phone: '', location: {}, specificAddress: '' });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = (await getProfile())?.data;
        if (!active || !data) return;
        setProfile(data);
        setShipping({ phone: data.phone || '', location: data.location || {}, specificAddress: data.specificAddress || '' });
        setEditingShipping(!hasShippingInfo(data));
      } catch (error) {
        // Without the profile the dialog still works; the server reports any missing shipping details.
      } finally {
        if (active) setProfileReady(true);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (isQuickBuy && product) {
      setFormData({
        message: 'Mua ngay',
        agreedPrice: product.price
      });
    }
  }, [isQuickBuy, product]);

  const handleInputChange = (name, value) => {
    setFormData(prev => ({ ...prev, [name]: value }));

    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const validateForm = () => {
    const newErrors = {};

    if (!isQuickBuy) {
      if (!formData.message.trim()) {
        newErrors.message = 'Vui lòng nhập tin nhắn';
      } else if (formData.message.trim().length < 10) {
        newErrors.message = 'Tin nhắn phải có ít nhất 10 ký tự';
      } else if (formData.message.trim().length > 500) {
        newErrors.message = 'Tin nhắn không được quá 500 ký tự';
      }

      if (!formData.agreedPrice || formData.agreedPrice <= 0) {
        newErrors.agreedPrice = 'Vui lòng nhập giá đề nghị hợp lệ';
      } else if (formData.agreedPrice < product.price) {
        newErrors.agreedPrice = 'Giá đề nghị phải bằng hoặc cao hơn giá sản phẩm';
      }
    }

    if (profile && editingShipping) {
      if (!PHONE_PATTERN.test(shipping.phone.trim())) {
        newErrors.phone = 'Số điện thoại phải bắt đầu bằng 0 và có 10-11 chữ số';
      }
      if (!isAddressComplete(shipping)) {
        newErrors.address = 'Vui lòng chọn Tỉnh/Thành phố, Phường/Xã và nhập số nhà, tên đường';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const saveShipping = async () => {
    const saved = {
      phone: shipping.phone.trim(),
      specificAddress: shipping.specificAddress.trim(),
      location: shipping.location
    };
    await updateProfile({ fullName: profile.fullName, ...saved });
    setProfile((current) => ({ ...current, ...saved, address: composeAddress(saved) }));
    setEditingShipping(false);
  };

  const handleSubmit = async () => {
    if (!validateForm()) {
      return;
    }

    setLoading(true);

    try {
      if (profile && editingShipping) await saveShipping();

      const requestData = {
        listingId: product._id,
        message: formData.message.trim(),
        agreedPrice: formData.agreedPrice
      };

      const response = await createPurchaseRequest(requestData);

      if (onSuccess) {
        onSuccess(response, { isQuickBuy });
      }
    } catch (error) {
      console.error('Error creating purchase request:', error);
      setErrors({
        submit: error.response?.data?.message || error.message || 'Có lỗi xảy ra khi gửi yêu cầu'
      });
    } finally {
      setLoading(false);
    }
  };

  const submitLabel = loading
    ? (isQuickBuy ? 'Đang xác nhận...' : 'Đang gửi...')
    : (isQuickBuy ? 'Xác nhận mua ngay' : 'Gửi yêu cầu');

  return (
    <Modal open centered footer={null} title="Gửi yêu cầu mua hàng" width={560} onCancel={onClose} mask={{ closable: false }}>
      <Flex gap={14} align="center" className="purchase-request-product">
        <img
          src={getImageUrl(product?.images?.[0]) || '/placeholder-image.jpg'}
          alt={product?.title}
        />
        <div className="purchase-request-product__text">
          <Typography.Title level={4}>{product?.title}</Typography.Title>
          <Typography.Text type="secondary">Giá niêm yết: <strong>{formatPrice(product?.price)} VND</strong></Typography.Text>
          <Typography.Text type="secondary">Người bán: <strong>{product?.seller?.fullName}</strong></Typography.Text>
        </div>
      </Flex>

      <Flex justify="space-between" align="center" gap={12} className="purchase-request-total">
        <Typography.Text strong>Tổng tiền thanh toán:</Typography.Text>
        <Typography.Text strong className="purchase-request-total__value">{formatPrice(product?.price)} VND</Typography.Text>
      </Flex>

      <Form layout="vertical" onFinish={handleSubmit} className="purchase-request-form">
        {profile && (
          <div className="purchase-request-shipping">
            <Flex justify="space-between" align="center" gap={12}>
              <Typography.Text strong>Thông tin nhận hàng</Typography.Text>
              {!editingShipping && (
                <Button type="link" size="small" onClick={() => setEditingShipping(true)}>Thay đổi</Button>
              )}
              {editingShipping && hasShippingInfo(profile) && (
                <Button type="link" size="small" onClick={() => setEditingShipping(false)}>Dùng địa chỉ đã lưu</Button>
              )}
            </Flex>

            {editingShipping ? (
              <>
                <Form.Item
                  label="Số điện thoại"
                  htmlFor="shipping-phone"
                  required
                  validateStatus={errors.phone ? 'error' : undefined}
                  help={errors.phone}
                >
                  <Input
                    id="shipping-phone"
                    type="tel"
                    value={shipping.phone}
                    placeholder="Ví dụ: 0912345678"
                    onChange={(e) => {
                      setShipping(prev => ({ ...prev, phone: e.target.value }));
                      setErrors(prev => ({ ...prev, phone: '' }));
                    }}
                  />
                </Form.Item>
                <AddressFields
                  idPrefix="shipping"
                  value={shipping}
                  onChange={(next) => {
                    setShipping(prev => ({ ...prev, ...next }));
                    setErrors(prev => ({ ...prev, address: '' }));
                  }}
                />
                {errors.address && <Typography.Text type="danger" role="alert">{errors.address}</Typography.Text>}
              </>
            ) : (
              <div className="purchase-request-shipping__summary">
                <Typography.Text>{profile.fullName} · {profile.phone}</Typography.Text>
                <Typography.Text type="secondary">{fullAddressOf(profile)}</Typography.Text>
              </div>
            )}
          </div>
        )}

        {!isQuickBuy && (
          <>
            <Form.Item
              label="Tin nhắn cho người bán"
              htmlFor="message"
              required
              validateStatus={errors.message ? 'error' : undefined}
              help={errors.message}
            >
              <Input.TextArea
                id="message"
                value={formData.message}
                onChange={(e) => handleInputChange('message', e.target.value)}
                placeholder="Xin chào, tôi muốn mua sản phẩm này. Có thể thương lượng giá được không?"
                rows={4}
                showCount={{ formatter: ({ count }) => `${count}/500 ký tự` }}
              />
            </Form.Item>

            <Form.Item
              label="Giá đề nghị"
              htmlFor="agreedPrice"
              required
              validateStatus={errors.agreedPrice ? 'error' : undefined}
              help={errors.agreedPrice}
              extra={`Giá tối thiểu: ${formatPrice(product?.price)} VND`}
            >
              <InputNumber
                id="agreedPrice"
                className="purchase-request-price"
                value={formData.agreedPrice}
                onChange={(value) => handleInputChange('agreedPrice', Number(value) || 0)}
                min={0}
                step={1000}
                suffix="VND"
              />
            </Form.Item>
          </>
        )}

        {errors.submit && <Alert className="purchase-request-error" type="error" showIcon role="alert" title={errors.submit} />}

        <Flex justify="flex-end" gap={12}>
          <Button onClick={onClose} disabled={loading}>Hủy</Button>
          <Button type="primary" htmlType="submit" loading={loading} disabled={!profileReady} icon={isQuickBuy ? <Check /> : <PaperPlaneTilt />}>
            {submitLabel}
          </Button>
        </Flex>
      </Form>
    </Modal>
  );
};

export default PurchaseRequest;
