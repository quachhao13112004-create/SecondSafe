import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Form } from 'antd';
import AddressFields from './AddressFields';
import locationService from '../services/location.service';
import AppProviders from '../ui/AppProviders';

jest.mock('../services/location.service', () => ({
  __esModule: true,
  default: { getProvinceList: jest.fn(), getWardList: jest.fn() }
}));

const PROVINCES = [{ code: 1, name: 'Thành phố Hà Nội' }, { code: 79, name: 'Thành phố Hồ Chí Minh' }];
const WARDS = [{ code: 4, name: 'Phường Ba Đình' }, { code: 8, name: 'Phường Cửa Nam' }];

function Harness({ initial = {}, onChange = jest.fn() }) {
  const [value, setValue] = React.useState(initial);
  return (
    <AppProviders language="vi" themeMode="light">
      <Form layout="vertical">
        <AddressFields value={value} onChange={(next) => { setValue(next); onChange(next); }} />
      </Form>
    </AppProviders>
  );
}

async function choose(name, option) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name }));
  fireEvent.click(await screen.findByText(option, { selector: '.ant-select-item-option-content' }));
}

beforeEach(() => {
  jest.clearAllMocks();
  locationService.getProvinceList.mockResolvedValue(PROVINCES);
  locationService.getWardList.mockResolvedValue(WARDS);
});

test('there is no district step and the ward stays disabled until a province is chosen', async () => {
  render(<Harness />);
  await waitFor(() => expect(locationService.getProvinceList).toHaveBeenCalled());

  expect(screen.queryByRole('combobox', { name: /Quận\/Huyện/ })).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Phường/Xã' })).toBeDisabled();
  expect(locationService.getWardList).not.toHaveBeenCalled();
});

test('choosing a province loads its wards, and choosing a ward completes the area', async () => {
  const onChange = jest.fn();
  render(<Harness onChange={onChange} />);

  await choose('Tỉnh/Thành phố', 'Thành phố Hà Nội');
  expect(onChange).toHaveBeenLastCalledWith({
    location: { city: 'Thành phố Hà Nội', district: '', ward: '', provinceCode: 1, districtCode: null, wardCode: null },
    specificAddress: ''
  });
  await waitFor(() => expect(locationService.getWardList).toHaveBeenCalledWith(1));

  await choose('Phường/Xã', 'Phường Ba Đình');
  expect(onChange).toHaveBeenLastCalledWith({
    location: { city: 'Thành phố Hà Nội', district: '', ward: 'Phường Ba Đình', provinceCode: 1, districtCode: null, wardCode: 4 },
    specificAddress: ''
  });
});

test('typing the street line updates the value and a full address preview', async () => {
  render(<Harness />);
  await choose('Tỉnh/Thành phố', 'Thành phố Hà Nội');
  await choose('Phường/Xã', 'Phường Ba Đình');

  fireEvent.change(screen.getByLabelText('Số nhà, tên đường'), { target: { value: '12 Phan Đình Phùng' } });

  expect(screen.getByText('Giao đến: 12 Phan Đình Phùng, Phường Ba Đình, Thành phố Hà Nội')).toBeInTheDocument();
});

test('changing the province clears the ward chosen under the previous one', async () => {
  const onChange = jest.fn();
  render(<Harness onChange={onChange} />);
  await choose('Tỉnh/Thành phố', 'Thành phố Hà Nội');
  await choose('Phường/Xã', 'Phường Ba Đình');

  await choose('Tỉnh/Thành phố', 'Thành phố Hồ Chí Minh');

  expect(onChange).toHaveBeenLastCalledWith({
    location: { city: 'Thành phố Hồ Chí Minh', district: '', ward: '', provinceCode: 79, districtCode: null, wardCode: null },
    specificAddress: ''
  });
});

test('search ignores accents and letter case', async () => {
  render(<Harness />);
  await waitFor(() => expect(locationService.getProvinceList).toHaveBeenCalled());

  const combobox = screen.getByRole('combobox', { name: 'Tỉnh/Thành phố' });
  fireEvent.mouseDown(combobox);
  fireEvent.change(combobox, { target: { value: 'HO CHI MINH' } });

  expect(await screen.findByText('Thành phố Hồ Chí Minh', { selector: '.ant-select-item-option-content' })).toBeInTheDocument();
  expect(screen.queryByText('Thành phố Hà Nội', { selector: '.ant-select-item-option-content' })).not.toBeInTheDocument();
});

test('a failed list load offers a retry that loads it again', async () => {
  locationService.getProvinceList.mockRejectedValueOnce(new Error('offline'));
  render(<Harness />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được danh sách địa chỉ');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

  await waitFor(() => expect(locationService.getProvinceList).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
});

test('a saved address from the old three-level lists is shown as text and asks to be chosen again', async () => {
  render(<Harness initial={{
    location: { city: 'Tỉnh Bình Dương', district: 'Thành phố Thủ Dầu Một', ward: 'Phường Phú Cường', provinceCode: 74, districtCode: 718, wardCode: 25747 },
    specificAddress: '5 Đại lộ Bình Dương'
  }} />);

  expect(await screen.findByText(/Địa chỉ đã lưu: 5 Đại lộ Bình Dương, Phường Phú Cường, Thành phố Thủ Dầu Một, Tỉnh Bình Dương/)).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Phường/Xã' })).toBeDisabled();
});

test('a saved address that matches the current lists is selected again', async () => {
  render(<Harness initial={{
    location: { city: 'Thành phố Hà Nội', district: '', ward: 'Phường Ba Đình', provinceCode: 1, districtCode: null, wardCode: 4 },
    specificAddress: '12 Phan Đình Phùng'
  }} />);

  await waitFor(() => expect(locationService.getWardList).toHaveBeenCalledWith(1));
  await waitFor(() => expect(screen.getByTitle('Phường Ba Đình')).toBeInTheDocument());
  expect(screen.getByTitle('Thành phố Hà Nội')).toBeInTheDocument();
  expect(screen.getByText('Giao đến: 12 Phan Đình Phùng, Phường Ba Đình, Thành phố Hà Nội')).toBeInTheDocument();
});
