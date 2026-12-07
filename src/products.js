/**
 * The two products: what they do (shown on the website) and how to read their plan lists.
 * Plans are fetched live from each app (src/plans.js); FALLBACK_PLANS match the launch price list each app
 * creates on first deploy and are shown only while an app cannot be reached.
 */
export const PRODUCTS = {
  hospital: {
    key: 'hospital',
    name: 'Hospital Management (HMIS)',
    shortName: 'Hospital',
    path: '/hospital',
    audience: 'Clinics, hospitals, diagnostic centres and hospital groups',
    summary: 'Run OPD, wards, pharmacy, lab and billing from one system, with each hospital’s data kept separate.',
    signupPath: '/register-hospital',
    signupLabel: 'Start free trial',
    trialDays: 14,
    features: [
      ['Out-patients and in-patients', 'Registration, appointments and OPD queues, admissions, beds, nursing notes and discharge.'],
      ['Emergency, OT and ICU', 'Triage, surgical cases and critical-care workflows for larger hospitals.'],
      ['Lab and radiology', 'Investigation orders, sample tracking, result entry and report release.'],
      ['Pharmacy and inventory', 'Formulary, stock batches, expiry-first dispensing and purchase orders.'],
      ['Billing and insurance', 'Patient invoices, deposits, insurance and TPA claims, and online payments to the hospital’s own account.'],
      ['Branches and roles', 'Several branches under one hospital, with separate access for doctors, nurses, reception, billing and administrators.'],
      ['ABHA support', 'ABHA numbers are stored encrypted, for hospitals connecting to India’s digital health records.'],
      ['Patient portal', 'Patients see their appointments, prescriptions and invoices online.'],
    ],
  },
  matrimony: {
    key: 'matrimony',
    name: 'Matrimonial Management',
    shortName: 'Matrimony',
    path: '/matrimony',
    audience: 'Marriage bureaus, matrimonial agencies and consultants',
    summary: 'Manage members, matches and memberships, and collect fees online, under your own agency name.',
    signupPath: '/agencies',
    signupLabel: 'Start free trial',
    trialDays: 14,
    features: [
      ['Member profiles', 'Detailed profiles with family, education, community and lifestyle details, verified by your staff.'],
      ['Matching and interests', 'Search, suggestions and interest requests between members, with your staff in control.'],
      ['Paid memberships', 'Membership packages paid online straight into your agency’s own Razorpay account.'],
      ['Branches and franchises', 'Head office, branch and franchise offices, each with its own staff and members.'],
      ['Shared member network', 'Optionally show your members to partner agencies on the platform, and see theirs, to widen matches.'],
      ['Your brand', 'Your agency name, logo and colours on the member site and staff console.'],
      ['Success stories and complaints', 'Publish success stories and handle member complaints and support tickets.'],
    ],
  },
};

const CYCLE_LABEL = { MONTHLY: 'month', QUARTERLY: 'quarter', ANNUAL: 'year', CUSTOM: 'term' };
const plural = (n, one, many) => (Number.isFinite(n) ? `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}` : '');

/** Common plan shape: { name, price, per, description, limits: [string] } (price 0 = priced on request). */
export function normalizeHospitalPlan(p) {
  return {
    name: p.name,
    price: Number(p.price_amount) || 0,
    per: CYCLE_LABEL[p.billing_cycle] || 'month',
    description: p.description || '',
    limits: [
      plural(Number(p.max_users), 'staff user', 'staff users'),
      plural(Number(p.max_branches), 'branch', 'branches'),
      plural(Number(p.max_beds), 'bed', 'beds'),
    ],
  };
}

export function normalizeMatrimonyPlan(p) {
  const branches = Number(p.maxBranches);
  return {
    name: p.name,
    price: Number(p.price) || 0,
    per: CYCLE_LABEL[p.billingCycle] || 'month',
    description: p.description || '',
    limits: [
      plural(Number(p.maxStaff), 'staff account', 'staff accounts'),
      plural(Number(p.maxMembers), 'member profile', 'member profiles'),
      branches === 0 ? 'Head office only' : plural(branches, 'branch office', 'branch offices'),
    ],
  };
}

/** Launch price list in each app's own API format (also served by the demo backend). */
export const LAUNCH_PLANS_RAW = {
  hospital: [
    { name: 'Clinic', price_amount: '1499', billing_cycle: 'MONTHLY', max_users: 20, max_branches: 1, max_beds: 25,
      description: 'For small clinics: OPD, patient records, billing and reports at one location.' },
    { name: 'Basic', price_amount: '2999', billing_cycle: 'MONTHLY', max_users: 50, max_branches: 1, max_beds: 100,
      description: 'Single hospital: OPD, IPD, emergency, doctors and nursing, lab, pharmacy, billing and reports.' },
    { name: 'Professional', price_amount: '5999', billing_cycle: 'MONTHLY', max_users: 100, max_branches: 3, max_beds: 200,
      description: 'Multi-department hospitals: OPD, IPD, emergency, OT/ICU, lab, radiology, pharmacy, insurance and up to 3 branches.' },
    { name: 'Enterprise', price_amount: '0', billing_cycle: 'ANNUAL', max_users: 1000, max_branches: 25, max_beds: 2500,
      description: 'Hospital groups: every module, many facilities, integrations and support commitments. Priced on request.' },
  ],
  matrimony: [
    { name: 'Starter', price: 999, billingCycle: 'MONTHLY', maxStaff: 2, maxMembers: 500, maxBranches: 0,
      description: 'For individual consultants and small bureaus: 2 staff accounts, up to 500 member profiles.' },
    { name: 'Professional', price: 1999, billingCycle: 'MONTHLY', maxStaff: 5, maxMembers: 2000, maxBranches: 1,
      description: 'For growing agencies: 5 staff accounts, up to 2,000 member profiles and one branch office.' },
    { name: 'Business', price: 3999, billingCycle: 'MONTHLY', maxStaff: 15, maxMembers: 10000, maxBranches: 3,
      description: 'For established agencies: 15 staff accounts, up to 10,000 member profiles and three branches.' },
    { name: 'Enterprise', price: 0, billingCycle: 'MONTHLY', maxStaff: 100, maxMembers: 100000, maxBranches: 25,
      description: 'Multiple branches and franchises with negotiated limits. Priced on request.' },
  ],
};

export const FALLBACK_PLANS = {
  hospital: LAUNCH_PLANS_RAW.hospital.map(normalizeHospitalPlan),
  matrimony: LAUNCH_PLANS_RAW.matrimony.map(normalizeMatrimonyPlan),
};

export const formatRupees = (n) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
