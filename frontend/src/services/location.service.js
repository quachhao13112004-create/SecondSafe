// Service để lấy dữ liệu địa chỉ Việt Nam
// Sử dụng API miễn phí từ provinces.open-api.vn

const BASE_URL = 'https://provinces.open-api.vn/api';

// Administrative units in force since 1 July 2025: provinces and cities, with wards directly beneath them.
const CURRENT_URL = 'https://provinces.open-api.vn/api/v2';
const responses = new Map();

async function fetchOnce(url) {
  if (!responses.has(url)) {
    responses.set(url, fetch(url).then((response) => {
      if (!response.ok) throw new Error(`Location request failed: ${response.status}`);
      return response.json();
    }));
  }
  try {
    return await responses.get(url);
  } catch (error) {
    responses.delete(url);
    throw error;
  }
}

const byVietnameseName = (a, b) => a.name.localeCompare(b.name, 'vi');

class LocationService {
  // Unlike the legacy methods below, these throw so the caller can offer a retry.
  async getProvinceList() {
    const data = await fetchOnce(`${CURRENT_URL}/p/`);
    return [...data].sort(byVietnameseName);
  }

  async getWardList(provinceCode) {
    const data = await fetchOnce(`${CURRENT_URL}/p/${provinceCode}?depth=2`);
    return [...(data.wards || [])].sort(byVietnameseName);
  }

  // Lấy danh sách tỉnh/thành phố
  async getProvinces() {
    try {
      const response = await fetch(`${BASE_URL}/p/`);
      const data = await response.json();
      return data.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    } catch (error) {
      console.error('Error fetching provinces:', error);
      return [];
    }
  }

  // Lấy danh sách quận/huyện theo tỉnh
  async getDistricts(provinceCode) {
    try {
      const response = await fetch(`${BASE_URL}/p/${provinceCode}?depth=2`);
      const data = await response.json();
      return data.districts.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    } catch (error) {
      console.error('Error fetching districts:', error);
      return [];
    }
  }

  // Lấy danh sách phường/xã theo quận/huyện
  async getWards(districtCode) {
    try {
      const response = await fetch(`${BASE_URL}/d/${districtCode}?depth=2`);
      const data = await response.json();
      return data.wards.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    } catch (error) {
      console.error('Error fetching wards:', error);
      return [];
    }
  }
}

const locationService = new LocationService();
export default locationService;
