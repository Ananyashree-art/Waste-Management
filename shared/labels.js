// Names and fixed lists used by both the server and the React pages.
export const CORP = 'Sample Municipal Corporation';
export const DEPT = 'Solid Waste Management Department';

export const ROLES = { ADMIN: 'Administrator', COLLECTOR: 'Waste collector', CITIZEN: 'Citizen' };

// the five bins of the segregation scheme; "recyclable" ones also get a recycling record when collected
export const CATEGORIES = {
  WET: { label: 'Wet waste', short: 'Wet', bin: 'Green bin', hint: 'Kitchen and garden waste that rots', recyclable: false },
  DRY: { label: 'Dry waste', short: 'Dry', bin: 'Blue bin', hint: 'Dry, non-recyclable rubbish', recyclable: false },
  RECYCLABLE: { label: 'Recyclable', short: 'Recyclable', bin: 'Yellow bag', hint: 'Plastic, paper, glass and metal', recyclable: true },
  HAZARDOUS: { label: 'Hazardous', short: 'Hazardous', bin: 'Red box', hint: 'Batteries, paint, medicines, sharps', recyclable: false },
  EWASTE: { label: 'E-waste', short: 'E-waste', bin: 'Grey box', hint: 'Old phones, chargers, bulbs, small electricals', recyclable: true },
};
export const CATEGORY_CODES = Object.keys(CATEGORIES);
export const RECYCLABLE_CODES = CATEGORY_CODES.filter((c) => CATEGORIES[c].recyclable);

// pickup time slots (no collection on Sundays)
export const SLOTS = {
  S08: { label: '8:00 am to 10:00 am', start: '08:00' },
  S10: { label: '10:00 am to 12:00 pm', start: '10:00' },
  S14: { label: '2:00 pm to 4:00 pm', start: '14:00' },
  S16: { label: '4:00 pm to 6:00 pm', start: '16:00' },
};
export const SLOT_CODES = Object.keys(SLOTS);
export const SLOT_CAPACITY = 4; // pickups one collector can take in one slot
export const BOOK_AHEAD_DAYS = 30;

export const REQUEST_STATUS = { PENDING: 'Pending', SCHEDULED: 'Scheduled', COLLECTED: 'Collected', CANCELLED: 'Cancelled' };

export const COMPLAINT_TYPES = {
  MISSED: 'Garbage not collected',
  OVERFLOW: 'Overflowing community bin',
  DUMPING: 'Illegal dumping',
  BURNING: 'Waste burning',
  STAFF: 'Collection staff behaviour',
  OTHER: 'Other',
};
export const COMPLAINT_STATUS = { OPEN: 'Open', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved', REJECTED: 'Rejected' };

export const RECYCLE_STATUS = { COLLECTED: 'Collected', SENT: 'Sent for recycling', RECYCLED: 'Recycled' };
export const RECYCLE_ORDER = ['COLLECTED', 'SENT', 'RECYCLED'];

export const VEHICLE_KINDS = { COMPACTOR: 'Compactor truck', TIPPER: 'Tipper', ECART: 'Battery e-cart', TRICYCLE: 'Pedal tricycle' };
export const VEHICLE_STATUS = { AVAILABLE: 'Available', REPAIR: 'Under repair', RETIRED: 'Retired' };

export const MAX_LOGIN_TRIES = 5;
export const LOCK_MINUTES = 15;

// WREQ-0007, COMP-0012, WREC-0103
export const ref = (prefix, id) => `${prefix}-${String(id).padStart(4, '0')}`;
