import React, { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, Select, Typography } from 'antd';
import locationService from '../services/location.service';
import { composeAddress, normalizeText } from '../utils/address';
import './AddressFields.css';

const EMPTY_LOCATION = { city: '', district: '', ward: '', provinceCode: null, districtCode: null, wardCode: null };

const toOptions = (items) => items.map((item) => ({ value: item.code, label: item.name }));
const matchesSearch = (input, option) => normalizeText(option?.label).includes(normalizeText(input));

const AddressFields = ({ value, onChange, disabled = false, idPrefix = 'address' }) => {
  const location = { ...EMPTY_LOCATION, ...(value?.location || {}) };
  const specificAddress = value?.specificAddress || '';

  const [provinces, setProvinces] = useState([]);
  const [wards, setWards] = useState([]);
  const [loadingProvinces, setLoadingProvinces] = useState(true);
  const [loadingWards, setLoadingWards] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Saved codes from the old three-level lists are not trusted: the code and the name must both match.
  const selectedProvince = provinces.find((province) => (
    province.code === location.provinceCode && normalizeText(province.name) === normalizeText(location.city)
  ));
  const selectedWard = wards.find((ward) => ward.code === location.wardCode);
  const provinceCode = selectedProvince?.code;

  useEffect(() => {
    let active = true;
    setLoadingProvinces(true);
    locationService.getProvinceList()
      .then((list) => { if (active) { setProvinces(list); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoadingProvinces(false); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    let active = true;
    if (!provinceCode) {
      setWards([]);
      return undefined;
    }
    setLoadingWards(true);
    locationService.getWardList(provinceCode)
      .then((list) => { if (active) { setWards(list); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoadingWards(false); });
    return () => { active = false; };
  }, [provinceCode, attempt]);

  const emit = (nextLocation, nextSpecific = specificAddress) => {
    onChange({ location: nextLocation, specificAddress: nextSpecific });
  };

  const handleProvince = (code) => {
    const province = provinces.find((item) => item.code === code);
    emit(province ? { ...EMPTY_LOCATION, city: province.name, provinceCode: province.code } : { ...EMPTY_LOCATION });
  };

  const handleWard = (code) => {
    const ward = wards.find((item) => item.code === code);
    emit(ward
      ? { ...location, district: '', districtCode: null, ward: ward.name, wardCode: ward.code }
      : { ...location, ward: '', wardCode: null });
  };

  const fullAddress = composeAddress({ specificAddress, location });
  const savedButUnmatched = !loadingProvinces && !failed && location.city && !selectedProvince;

  return (
    <div className="address-fields">
      {failed && (
        <Alert
          type="warning"
          showIcon
          role="alert"
          title="Không tải được danh sách địa chỉ"
          action={<Button size="small" onClick={() => setAttempt((count) => count + 1)}>Thử lại</Button>}
        />
      )}

      <Form.Item label="Tỉnh/Thành phố" htmlFor={`${idPrefix}-province`} required>
        <Select
          id={`${idPrefix}-province`}
          showSearch
          allowClear
          placeholder="Chọn Tỉnh/Thành phố"
          loading={loadingProvinces}
          disabled={disabled}
          filterOption={matchesSearch}
          value={selectedProvince?.code}
          options={toOptions(provinces)}
          onChange={handleProvince}
        />
      </Form.Item>

      <Form.Item label="Phường/Xã" htmlFor={`${idPrefix}-ward`} required>
        <Select
          id={`${idPrefix}-ward`}
          showSearch
          allowClear
          placeholder="Chọn Phường/Xã"
          loading={loadingWards}
          disabled={disabled || !selectedProvince}
          filterOption={matchesSearch}
          value={selectedWard?.code}
          options={toOptions(wards)}
          onChange={handleWard}
        />
      </Form.Item>

      <Form.Item label="Số nhà, tên đường" htmlFor={`${idPrefix}-detail`} required>
        <Input
          id={`${idPrefix}-detail`}
          value={specificAddress}
          maxLength={150}
          disabled={disabled}
          placeholder="Ví dụ: 10 Nguyễn Huệ"
          onChange={(event) => emit(location, event.target.value)}
        />
      </Form.Item>

      {savedButUnmatched && (
        <Typography.Text type="secondary" className="address-fields__note">
          Địa chỉ đã lưu: {fullAddress}. Hãy chọn lại Tỉnh/Thành phố và Phường/Xã theo đơn vị hành chính hiện hành.
        </Typography.Text>
      )}
      {!savedButUnmatched && fullAddress && (
        <Typography.Text type="secondary" className="address-fields__note">Giao đến: {fullAddress}</Typography.Text>
      )}
    </div>
  );
};

export default AddressFields;
