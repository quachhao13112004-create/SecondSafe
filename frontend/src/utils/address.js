export const PHONE_PATTERN = /^0\d{9,10}$/;

export const normalizeText = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/[đĐ]/g, 'd')
  .toLowerCase()
  .trim();

const clean = (value) => String(value || '').trim();

export const composeAddress = ({ specificAddress, location } = {}) => [
  specificAddress,
  location?.ward,
  location?.district,
  location?.city
].map(clean).filter(Boolean).join(', ');

export const fullAddressOf = (profile) => clean(profile?.address) || composeAddress(profile);

export const hasShippingInfo = (profile) => Boolean(clean(profile?.phone) && fullAddressOf(profile));

// A new address is complete once the province, the ward and the street line are all given.
export const isAddressComplete = ({ specificAddress, location } = {}) => Boolean(
  location?.provinceCode && location?.wardCode && clean(specificAddress)
);
