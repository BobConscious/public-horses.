export const wearPresets = ['Closed-toe shoes', 'Clothes that can get dirty', 'Comfortable indoor layers'];
export const greetingDurationMs = 10000;
export const greetingVideoLimit = 1800000;

export function validArrivalPin(pin) {
  return Number.isFinite(pin?.lat) && Math.abs(pin.lat) <= 85
    && Number.isFinite(pin.lng) && Math.abs(pin.lng) <= 180;
}

export function arrivalPinUrl({ lat, lng }) {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=19/${lat}/${lng}`;
}
