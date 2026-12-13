// Demo data for a made-up municipal corporation. All people, phone numbers and addresses are invented.
// Dates are placed around today so the pages always have something current to show.
// Run on its own with "npm run seed" (wipes and refills data/wms.db).
import { fileURLToPath } from 'node:url';
import { openDb, now, today, addDays, weekday } from './db.js';
import { hashPassword } from './auth.js';
import { slotText } from './lib.js';
import { CATEGORIES } from '../shared/labels.js';

const PASSWORD = 'demo1234';

const WARDS = [
  ['Ward 1', 'Sector I'],
  ['Ward 2', 'Sector II'],
  ['Ward 3', 'Sector III'],
  ['Ward 4', 'Sector V'],
  ['Ward 5', 'Lake Town side'],
];

const STAFF = [
  ['Sudipta Ghoshal', 'admin@samplemc.example.org', '9830011101', 'ADMIN', null],
  ['Rakesh Mondal', 'collector@samplemc.example.org', '9830011102', 'COLLECTOR', 1],
  ['Hasina Begum', 'hasina@samplemc.example.org', '9830011103', 'COLLECTOR', 2],
  ['Tapan Haldar', 'tapan@samplemc.example.org', '9830011104', 'COLLECTOR', 3],
  ['Mithun Sardar', 'mithun@samplemc.example.org', '9830011105', 'COLLECTOR', 4],
];

const CITIZENS = [
  ['Priya Sen', 'citizen@example.com', '9876500001', 1, 'BF-142, Sector I'],
  ['Arindam Roy', 'arindam.roy@example.com', '9876500002', 1, 'CA-17, Sector I'],
  ['Moumita Paul', 'moumita.paul@example.com', '9876500003', 2, 'DL-56, Sector II'],
  ['Farhan Ali', 'farhan.ali@example.com', '9876500004', 2, 'EC-9, Sector II'],
  ['Sneha Agarwal', 'sneha.agarwal@example.com', '9876500005', 3, 'GD-211, Sector III'],
  ['Kunal Dutta', 'kunal.dutta@example.com', '9876500006', 3, 'HB-38, Sector III'],
  ['Rina Das', 'rina.das@example.com', '9876500007', 4, 'Block EP, Sector V'],
  ['Joydeep Saha', 'joydeep.saha@example.com', '9876500008', 5, '12 Lake Town Road'],
];

const VEHICLES = [
  ['WB 26 K 4471', 'COMPACTOR', 6000, 1, 'AVAILABLE', ''],
  ['WB 26 K 4472', 'TIPPER', 3500, 2, 'AVAILABLE', ''],
  ['WB 26 L 1180', 'ECART', 500, 3, 'AVAILABLE', 'Narrow lanes'],
  ['WB 26 L 1181', 'ECART', 500, 4, 'REPAIR', 'Battery being replaced'],
  ['WB 26 M 2093', 'TIPPER', 3500, 5, 'AVAILABLE', ''],
];

const GUIDE = [
  ['Vegetable peels', 'WET', 'Drain extra water first.'],
  ['Cooked food leftovers', 'WET', 'No plastic wrapping.'],
  ['Tea leaves and coffee grounds', 'WET', ''],
  ['Fruit waste', 'WET', ''],
  ['Garden leaves and flowers', 'WET', 'Large branches need a separate request.'],
  ['Egg shells', 'WET', ''],
  ['Used tissue paper', 'DRY', 'Soiled paper cannot be recycled.'],
  ['Chips and snack packets', 'DRY', 'Multi-layer packaging is not recycled here.'],
  ['Sanitary pads and diapers', 'DRY', 'Wrap in newspaper and mark with a red dot.'],
  ['Broken ceramic cup', 'DRY', 'Wrap sharp pieces.'],
  ['Rubber slippers', 'DRY', ''],
  ['Plastic bottle', 'RECYCLABLE', 'Rinse and squash.'],
  ['Newspaper', 'RECYCLABLE', 'Keep it dry and tied.'],
  ['Paper / cardboard', 'RECYCLABLE', 'Flatten boxes.'],
  ['Glass bottle', 'RECYCLABLE', 'Do not break it.'],
  ['Aluminium can', 'RECYCLABLE', 'Rinse and squash.'],
  ['Milk packet', 'RECYCLABLE', 'Cut one corner, rinse, dry.'],
  ['Steel utensils', 'RECYCLABLE', ''],
  ['Used battery', 'HAZARDOUS', 'Never put batteries in the wet or dry bin.'],
  ['Expired medicines', 'HAZARDOUS', 'Keep in the original strip or bottle.'],
  ['Paint tin', 'HAZARDOUS', 'Close the lid tightly.'],
  ['Syringe or blade', 'HAZARDOUS', 'Put in a hard box before handing over.'],
  ['Pesticide can', 'HAZARDOUS', ''],
  ['Old mobile phone', 'EWASTE', 'Remove the SIM and memory card.'],
  ['Charger and cables', 'EWASTE', ''],
  ['CFL / tube light', 'EWASTE', 'Hand over unbroken; contains mercury.'],
  ['Broken mixer grinder', 'EWASTE', ''],
];

const DESCRIPTIONS = {
  WET: ['Two buckets of kitchen waste', 'Garden leaves after cleaning the lawn', 'Kitchen waste from a family function', 'Fruit and vegetable waste'],
  DRY: ['Dry household rubbish, three bags', 'Old mattress foam and cloth pieces', 'Bags of dry waste from house cleaning'],
  RECYCLABLE: ['Old newspapers and cartons', 'Plastic bottles and paper, sorted', 'Cardboard boxes after shifting house', 'Glass bottles and tins'],
  HAZARDOUS: ['Used batteries and expired medicines', 'Old paint tins, lids closed', 'Tube of pesticide and a few spray cans'],
  EWASTE: ['Old phone, chargers and a router', 'A broken mixer grinder and CFL bulbs', 'Old keyboard and cables'],
};

const COMPLAINTS = [
  ['MISSED', 'Waste has not been collected for two days from our lane.', 'RESOLVED', 'Sorry for the delay. The lane was covered on the next round and the collector has been reminded.'],
  ['OVERFLOW', 'Community bin near the market is overflowing onto the road.', 'IN_PROGRESS', 'Extra trip planned for tomorrow morning.'],
  ['DUMPING', 'Construction debris dumped beside the park gate.', 'OPEN', ''],
  ['BURNING', 'Someone burns leaves and plastic every evening behind block C.', 'IN_PROGRESS', 'Ward inspector will visit this week.'],
  ['MISSED', 'Scheduled pickup did not happen in the morning slot.', 'OPEN', ''],
  ['STAFF', 'Collector mixed the segregated bags in one cart.', 'RESOLVED', 'Spoke to the team. Separate compartments are now used for every pickup.'],
  ['OVERFLOW', 'Bin at the bus stop has been full since Monday.', 'RESOLVED', 'Bin cleared and a second bin placed at the stop.'],
  ['OTHER', 'Please place a bin near the new community hall.', 'REJECTED', 'A bin is already planned for the hall gate next month; this request is closed for now.'],
  ['DUMPING', 'Plastic waste thrown into the canal near the bridge.', 'OPEN', ''],
  ['MISSED', 'E-waste pickup request still pending after a week.', 'RESOLVED', 'Pickup scheduled and done. Thank you for your patience.'],
];

// a fixed pseudo-random sequence so every fresh database looks the same
function rng(seed) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

// the nearest working day (Mon-Sat) on or before / after the given day
const workBack = (d) => (weekday(d) === 0 ? addDays(d, -1) : d);
const workFwd = (d) => (weekday(d) === 0 ? addDays(d, 1) : d);

export function seed(db) {
  const rand = rng(7);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const T = today();
  const stamp = now();
  const hash = hashPassword(PASSWORD);
  const at = (day, hh = 9, mm = 0) => `${day} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`;

  db.tx(() => {
    for (const t of ['notifications', 'activity', 'complaints', 'collections', 'request_log', 'requests', 'waste_items', 'vehicles', 'users', 'wards']) db.exec(`DELETE FROM ${t}`);

    WARDS.forEach(([name, area], i) => db.run('INSERT INTO wards (id, name, area) VALUES (?, ?, ?)', i + 1, name, area));
    const staffIds = {};
    for (const [name, email, phone, role, ward] of STAFF) {
      staffIds[email] = Number(db.run('INSERT INTO users (name, email, phone, address, ward_id, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        name, email, phone, role === 'ADMIN' ? 'Municipal office, Sector I' : '', ward, role, hash, at(addDays(T, -120))).lastInsertRowid);
    }
    const adminId = staffIds['admin@samplemc.example.org'];
    const collectorByWard = { 1: staffIds['collector@samplemc.example.org'], 2: staffIds['hasina@samplemc.example.org'], 3: staffIds['tapan@samplemc.example.org'], 4: staffIds['mithun@samplemc.example.org'], 5: staffIds['tapan@samplemc.example.org'] };
    const citizens = CITIZENS.map(([name, email, phone, ward, address], i) => ({
      id: Number(db.run("INSERT INTO users (name, email, phone, address, ward_id, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, 'CITIZEN', ?, ?)",
        name, email, phone, address, ward, hash, at(addDays(T, -90 + i * 3))).lastInsertRowid),
      ward, address, name,
    }));
    const vehicleByWard = {};
    for (const [reg, kind, cap, ward, status, notes] of VEHICLES) {
      const id = Number(db.run('INSERT INTO vehicles (reg_no, kind, capacity_kg, ward_id, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        reg, kind, cap, ward, status, notes, stamp, stamp).lastInsertRowid);
      if (status === 'AVAILABLE') vehicleByWard[ward] = id;
    }
    vehicleByWard[4] = vehicleByWard[3];
    for (const [name, cat, tip] of GUIDE) db.run('INSERT INTO waste_items (name, category, tip, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)', name, cat, tip, adminId, stamp);

    const cats = Object.keys(CATEGORIES);
    const slots = ['S08', 'S10', 'S14', 'S16'];
    const log = (id, status, txt, by, when) => db.run('INSERT INTO request_log (request_id, status, text, by_user, created_at) VALUES (?, ?, ?, ?, ?)', id, status, txt, by, when);

    function addRequest({ citizen, category, created, state, pickup, slot, note = '' }) {
      const kg = Math.round((3 + rand() * 25) * 2) / 2;
      const desc = pick(DESCRIPTIONS[category]);
      const id = Number(db.run(`INSERT INTO requests (citizen_id, category, ward_id, address, landmark, description, approx_kg, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`, citizen.id, category, citizen.ward, citizen.address, '', desc, kg, at(created, 8 + Math.floor(rand() * 10), 5), at(created, 18)).lastInsertRowid);
      log(id, 'PENDING', 'Request submitted', citizen.id, at(created, 8, 5));
      if (state === 'PENDING') return id;
      const collector = collectorByWard[citizen.ward];
      const vehicle = vehicleByWard[citizen.ward] || null;
      if (state === 'CANCELLED') {
        db.run("UPDATE requests SET status = 'CANCELLED', note = ?, updated_at = ? WHERE id = ?", note || 'Cancelled by the citizen', at(created, 19), id);
        log(id, 'CANCELLED', `Cancelled: ${note || 'Cancelled by the citizen'}`, citizen.id, at(created, 19));
        return id;
      }
      db.run("UPDATE requests SET status = 'SCHEDULED', pickup_date = ?, slot = ?, collector_id = ?, vehicle_id = ?, updated_at = ? WHERE id = ?", pickup, slot, collector, vehicle, at(created, 12), id);
      log(id, 'SCHEDULED', `Scheduled for ${slotText(pickup, slot)} with ${STAFF.find((s) => staffIds[s[1]] === collector)[0]}`, adminId, at(created, 12));
      if (state === 'SCHEDULED') return id;
      // collected: the main category plus, sometimes, a second one found in the bags
      const lines = [[category, kg]];
      if (rand() < 0.45) {
        const extra = pick(cats.filter((c) => c !== category));
        lines.push([extra, Math.round((1 + rand() * 6) * 2) / 2]);
      }
      const doneAt = at(pickup, Number(slot.slice(1)) + 1, 10);
      for (const [c, w] of lines) {
        let rs = null;
        if (CATEGORIES[c].recyclable) {
          const age = (Date.parse(T) - Date.parse(pickup)) / 86400000;
          rs = age > 14 ? 'RECYCLED' : age > 5 ? (rand() < 0.6 ? 'SENT' : 'COLLECTED') : 'COLLECTED';
        }
        db.run('INSERT INTO collections (request_id, category, kg, recycle_status, recycler, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          id, c, w, rs, rs && rs !== 'COLLECTED' ? (c === 'EWASTE' ? 'Authorised e-waste recycler (sample)' : 'Ward material recovery facility') : '', doneAt, doneAt);
      }
      db.run("UPDATE requests SET status = 'COLLECTED', collected_at = ?, updated_at = ? WHERE id = ?", doneAt, doneAt, id);
      const total = lines.reduce((s, l) => s + l[1], 0);
      log(id, 'COLLECTED', `Collected ${total.toFixed(1)} kg (${lines.map(([c, w]) => `${CATEGORIES[c].short} ${w}`).join(', ')})`, collector, doneAt);
      return id;
    }

    // past 45 days: mostly collected, a few cancelled
    const ids = [];
    for (let i = 0; i < 38; i++) {
      const created = addDays(T, -45 + Math.floor(i * 1.15));
      const citizen = citizens[i % citizens.length];
      const category = i % 5 === 0 ? 'RECYCLABLE' : pick(cats);
      if (i % 11 === 7) { ids.push(addRequest({ citizen, category, created, state: 'CANCELLED', note: pick(['Waste given to a local scrap dealer', 'Raised by mistake', 'Shifting date changed']) })); continue; }
      const pickup = workFwd(addDays(created, 1 + Math.floor(rand() * 2)));
      if (pickup >= T) { ids.push(addRequest({ citizen, category, created, state: 'PENDING' })); continue; }
      ids.push(addRequest({ citizen, category, created, state: 'COLLECTED', pickup, slot: pick(slots) }));
    }
    // still open: two overdue for the demo collector, some for the next working days, and a waiting queue
    const lastWork = workBack(addDays(T, -1));
    addRequest({ citizen: citizens[0], category: 'RECYCLABLE', created: addDays(lastWork, -1), state: 'SCHEDULED', pickup: lastWork, slot: 'S14' });
    addRequest({ citizen: citizens[1], category: 'WET', created: addDays(lastWork, -1), state: 'SCHEDULED', pickup: lastWork, slot: 'S16' });
    const nextWork = workFwd(addDays(T, 1));
    const later = workFwd(addDays(nextWork, 1));
    addRequest({ citizen: citizens[0], category: 'EWASTE', created: addDays(T, -1), state: 'SCHEDULED', pickup: nextWork, slot: 'S10' });
    addRequest({ citizen: citizens[1], category: 'DRY', created: addDays(T, -1), state: 'SCHEDULED', pickup: nextWork, slot: 'S08' });
    addRequest({ citizen: citizens[2], category: 'WET', created: addDays(T, -1), state: 'SCHEDULED', pickup: nextWork, slot: 'S10' });
    addRequest({ citizen: citizens[4], category: 'HAZARDOUS', created: addDays(T, -2), state: 'SCHEDULED', pickup: later, slot: 'S14' });
    const first = addRequest({ citizen: citizens[0], category: 'WET', created: T, state: 'PENDING' });
    db.run('UPDATE requests SET preferred_date = ?, preferred_slot = ?, description = ? WHERE id = ?', later, 'S10', 'Kitchen waste from a family function', first);
    addRequest({ citizen: citizens[3], category: 'RECYCLABLE', created: addDays(T, -1), state: 'PENDING' });
    addRequest({ citizen: citizens[5], category: 'EWASTE', created: T, state: 'PENDING' });
    addRequest({ citizen: citizens[6], category: 'DRY', created: addDays(T, -2), state: 'PENDING' });
    addRequest({ citizen: citizens[7], category: 'HAZARDOUS', created: T, state: 'PENDING' });

    COMPLAINTS.forEach(([type, desc, status, response], i) => {
      const c = citizens[(i * 3) % citizens.length];
      const created = addDays(T, -30 + i * 3);
      const linked = type === 'MISSED' ? db.get('SELECT id FROM requests WHERE citizen_id = ? ORDER BY id DESC LIMIT 1', c.id)?.id : null;
      db.run(`INSERT INTO complaints (citizen_id, type, ward_id, location, description, request_id, status, response, handled_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, c.id, type, c.ward, `Near ${c.address}`, desc, linked || null, status, response,
      status === 'OPEN' ? null : adminId, at(created, 10, 30), at(addDays(created, status === 'OPEN' ? 0 : 1), 15));
    });

    const welcome = [
      [citizens[0].id, 'Welcome to WMS', 'Request a pickup, track it, and check the sorting guide.', '/guide'],
      [adminId, 'Pickups waiting', 'There are new pickup requests to schedule.', '/requests?status=PENDING'],
      [collectorByWard[1], 'Pickups to finish', 'Two pickups from the last working day are still open.', '/home'],
    ];
    for (const [u, t, b, l] of welcome) db.run('INSERT INTO notifications (user_id, title, body, link, created_at) VALUES (?, ?, ?, ?, ?)', u, t, b, l, stamp);
  });

  return `Seeded demo data: ${WARDS.length} wards, ${STAFF.length + CITIZENS.length} accounts (password ${PASSWORD}). `
    + 'Admin admin@samplemc.example.org, collector collector@samplemc.example.org, citizen citizen@example.com';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const db = openDb();
  console.log(seed(db));
  db.close();
}
