export type ProductCategory = 'watches' | 'jewelry' | 'leather' | 'eyewear' | 'fragrance';

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  nameAr: string;
  brand: string;
  category: ProductCategory;
  variant: string;
  variantAr: string;
  cost: number;
  price: number;
  stock: number;
  reorderPoint: number;
  reserved: number;
  vault: string;
  vaultAr: string;
  accentColor: string;
  material: string;
  materialAr: string;
}

export interface Customer {
  id: string;
  name: string;
  nameAr: string;
  phone: string;
  email: string;
  tier: 'vip' | 'gold' | 'silver';
  visits: number;
  lifetimeSpend: number;
  lastVisit: string;
}

export interface Supplier {
  id: string;
  name: string;
  nameAr: string;
  origin: string;
  originAr: string;
  leadTimeDays: number;
  activePOs: number;
  balance: number;
  status: 'active' | 'pending';
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplier: string;
  supplierAr: string;
  productId: string;
  itemsCount: number;
  total: number;
  eta: string;
  status: 'completed' | 'pending' | 'approved';
}

export interface ExpenseRecord {
  id: string;
  date: string;
  category: string;
  categoryAr: string;
  vendor: string;
  vendorAr: string;
  method: string;
  amount: number;
  status: 'paid' | 'pending';
}

export interface TransactionLineItem {
  productId: string;
  qty: number;
  price: number;
}

export interface TransactionRecord {
  id: string;
  invoiceNo: string;
  date: string;
  customerId?: string;
  client: string;
  clientAr: string;
  channel: 'Boutique POS' | 'VIP Concierge' | 'Online Atelier';
  payment: 'Apple Pay' | 'Mada / Card' | 'Cash' | 'Split';
  subtotal: number;
  vat: number;
  total: number;
  status: 'completed' | 'pending' | 'cancelled' | 'returned';
  items?: TransactionLineItem[];
}

export interface UserRecord {
  id: string;
  name: string;
  nameAr: string;
  email: string;
  role: string;
  roleAr: string;
  branch: string;
  branchAr: string;
  lastActive: string;
  status: 'active' | 'pending';
  permissions: string[];
}

export const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'p1',
    sku: 'TL-WCH-001',
    barcode: '6221000001011',
    name: 'Chronographe Royal 41mm',
    nameAr: 'ساعة كرونوغراف رويال 41 مم',
    brand: 'Maison Aurelia',
    category: 'watches',
    variant: '41mm • Rose Gold',
    variantAr: '41 مم • ذهب وردي',
    cost: 18500,
    price: 29800,
    stock: 2,
    reorderPoint: 4,
    reserved: 1,
    vault: 'Cairo Vault A',
    vaultAr: 'خزنة القاهرة أ',
    accentColor: '#D4AF70',
    material: '18K Rose Gold & Sapphire',
    materialAr: 'ذهب وردي عيار 18 وياقوت',
  },
  {
    id: 'p2',
    sku: 'TL-JWL-014',
    barcode: '6221000001028',
    name: 'Lumière Pavé Cuff Bracelet',
    nameAr: 'سوار لوميير مرصع بالألماس',
    brand: 'Atelier Lumière',
    category: 'jewelry',
    variant: 'Medium • 18K Yellow',
    variantAr: 'وسط • ذهب أصفر 18',
    cost: 9200,
    price: 16400,
    stock: 7,
    reorderPoint: 3,
    reserved: 0,
    vault: 'Cairo Vault A',
    vaultAr: 'خزنة القاهرة أ',
    accentColor: '#E5C687',
    material: '18K Yellow Gold • 1.4ct',
    materialAr: 'ذهب أصفر عيار 18 • 1.4 قيراط',
  },
  {
    id: 'p3',
    sku: 'TL-LTH-008',
    barcode: '6221000001035',
    name: 'Vendôme Alligator Clutch',
    nameAr: 'حقيبة فاندوم جلد التمساح',
    brand: 'Maison Valmont',
    category: 'leather',
    variant: 'Obsidian Matte',
    variantAr: 'أسود مطفي',
    cost: 6800,
    price: 12900,
    stock: 5,
    reorderPoint: 3,
    reserved: 1,
    vault: 'Showroom Display',
    vaultAr: 'صالة العرض الرئيسية',
    accentColor: '#B58B4B',
    material: 'Matte Niloticus Crocodile',
    materialAr: 'جلد تمساح نيلي مطفي',
  },
  {
    id: 'p4',
    sku: 'TL-EYE-022',
    barcode: '6221000001042',
    name: 'Sovereign Titanium Aviator',
    nameAr: 'نظارة سوفرين تيتانيوم',
    brand: 'Optique Genève',
    category: 'eyewear',
    variant: '58mm • Gold Frame',
    variantAr: '58 مم • إطار ذهبي',
    cost: 1450,
    price: 3400,
    stock: 14,
    reorderPoint: 5,
    reserved: 0,
    vault: 'Showroom Display',
    vaultAr: 'صالة العرض الرئيسية',
    accentColor: '#C8A464',
    material: '24K Gold-Plated Titanium',
    materialAr: 'تيتانيوم مطلي ذهب عيار 24',
  },
  {
    id: 'p5',
    sku: 'TL-FRG-005',
    barcode: '6221000001059',
    name: 'Oud Impérial Extrait 100ml',
    nameAr: 'عطر عود إمبيريال إكستريت 100 مل',
    brand: 'Parfums de Nuit',
    category: 'fragrance',
    variant: '100ml • Extrait',
    variantAr: '100 مل • إكستريت',
    cost: 780,
    price: 1950,
    stock: 22,
    reorderPoint: 8,
    reserved: 2,
    vault: 'Boutique Gallery',
    vaultAr: 'معرض البوتيك',
    accentColor: '#D4AF70',
    material: 'Aged Cambodian Oud & Amber',
    materialAr: 'عود كمبودي معتق وعنبر',
  },
  {
    id: 'p6',
    sku: 'TL-WCH-009',
    barcode: '6221000001066',
    name: 'Tourbillon Squelette Obsidian',
    nameAr: 'ساعة توربيون سكيليت أوبسيديان',
    brand: 'Horlogerie Suisse',
    category: 'watches',
    variant: '42mm • Carbon',
    variantAr: '42 مم • كربون',
    cost: 42000,
    price: 68500,
    stock: 1,
    reorderPoint: 2,
    reserved: 0,
    vault: 'VIP Private Salon',
    vaultAr: 'صالون كبار الشخصيات',
    accentColor: '#D4AF70',
    material: 'Forged Carbon & 18K Gold',
    materialAr: 'كربون مطروق وذهب عيار 18',
  },
  {
    id: 'p7',
    sku: 'TL-JWL-019',
    barcode: '6221000001073',
    name: 'Étoile Signet Emerald Ring',
    nameAr: 'خاتم إيتوال بالزمرد',
    brand: 'Atelier Lumière',
    category: 'jewelry',
    variant: 'Size 54 • Emerald',
    variantAr: 'مقاس 54 • زمرد',
    cost: 5400,
    price: 9800,
    stock: 0,
    reorderPoint: 3,
    reserved: 0,
    vault: 'Cairo Vault A',
    vaultAr: 'خزنة القاهرة أ',
    accentColor: '#52C48A',
    material: 'Colombian Emerald & Gold',
    materialAr: 'زمرد كولومبي وذهب',
  },
  {
    id: 'p8',
    sku: 'TL-LTH-012',
    barcode: '6221000001080',
    name: 'Milanese Calfskin Weekender',
    nameAr: 'حقيبة سفر ميلانيز جلد طبيعي',
    brand: 'Pelletteria Milano',
    category: 'leather',
    variant: 'Espresso • 48cm',
    variantAr: 'إسبريسو • 48 سم',
    cost: 4900,
    price: 8900,
    stock: 6,
    reorderPoint: 4,
    reserved: 0,
    vault: 'Showroom Display',
    vaultAr: 'صالة العرض الرئيسية',
    accentColor: '#B58B4B',
    material: 'Full-Grain Tuscan Calfskin',
    materialAr: 'جلد عجل توسكان طبيعي',
  },
];

export const INITIAL_CUSTOMERS: Customer[] = [
  {
    id: 'c1',
    name: 'Noura El-Sherif',
    nameAr: 'نورة الشريف',
    phone: '+20 100 442 8891',
    email: 'noura.office@private.eg',
    tier: 'vip',
    visits: 18,
    lifetimeSpend: 412500,
    lastVisit: '2026-11-24',
  },
  {
    id: 'c2',
    name: 'Tariq El-Mansour',
    nameAr: 'طارق المنصور',
    phone: '+20 101 918 2204',
    email: 't.elmansour@holding.eg',
    tier: 'vip',
    visits: 11,
    lifetimeSpend: 238900,
    lastVisit: '2026-11-22',
  },
  {
    id: 'c3',
    name: 'Laila El-Ghamdi',
    nameAr: 'ليلى الغامدي',
    phone: '+20 111 301 7742',
    email: 'laila.g@atelier.eg',
    tier: 'gold',
    visits: 7,
    lifetimeSpend: 86400,
    lastVisit: '2026-11-19',
  },
  {
    id: 'c4',
    name: 'Faisal El-Harbi',
    nameAr: 'فيصل الحربي',
    phone: '+20 122 771 0093',
    email: 'faisal.harbi@ventures.eg',
    tier: 'silver',
    visits: 3,
    lifetimeSpend: 24200,
    lastVisit: '2026-11-14',
  },
];

export const INITIAL_SUPPLIERS: Supplier[] = [
  {
    id: 's1',
    name: 'Maison Aurelia Genève',
    nameAr: 'دار أوريليا جنيف',
    origin: 'Switzerland',
    originAr: 'سويسرا',
    leadTimeDays: 21,
    activePOs: 2,
    balance: 145000,
    status: 'active',
  },
  {
    id: 's2',
    name: 'Maison Valmont Paris',
    nameAr: 'دار فالمون باريس',
    origin: 'France',
    originAr: 'فرنسا',
    leadTimeDays: 14,
    activePOs: 1,
    balance: 68400,
    status: 'active',
  },
  {
    id: 's3',
    name: 'Pelletteria Milano S.r.l',
    nameAr: 'بيليتيريا ميلانو',
    origin: 'Italy',
    originAr: 'إيطاليا',
    leadTimeDays: 18,
    activePOs: 1,
    balance: 32000,
    status: 'active',
  },
  {
    id: 's4',
    name: 'Optique Genève',
    nameAr: 'أوبتيك جنيف',
    origin: 'Switzerland',
    originAr: 'سويسرا',
    leadTimeDays: 10,
    activePOs: 0,
    balance: 0,
    status: 'pending',
  },
];

export const INITIAL_PURCHASES: PurchaseOrder[] = [
  {
    id: 'po1',
    poNumber: 'PO-2026-112',
    supplier: 'Maison Aurelia Genève',
    supplierAr: 'دار أوريليا جنيف',
    productId: 'p1',
    itemsCount: 8,
    total: 148000,
    eta: '2026-12-08',
    status: 'approved',
  },
  {
    id: 'po2',
    poNumber: 'PO-2026-109',
    supplier: 'Maison Valmont Paris',
    supplierAr: 'دار فالمون باريس',
    productId: 'p3',
    itemsCount: 12,
    total: 81600,
    eta: '2026-11-28',
    status: 'completed',
  },
  {
    id: 'po3',
    poNumber: 'PO-2026-104',
    supplier: 'Pelletteria Milano S.r.l',
    supplierAr: 'بيليتيريا ميلانو',
    productId: 'p8',
    itemsCount: 15,
    total: 54200,
    eta: '2026-12-03',
    status: 'pending',
  },
];

export const INITIAL_EXPENSES: ExpenseRecord[] = [
  {
    id: 'e1',
    date: '2026-11-24',
    category: 'Boutique Lease',
    categoryAr: 'إيجار البوتيك',
    vendor: 'Zamalek Luxury Properties',
    vendorAr: 'عقارات الزمالك الفاخرة',
    method: 'Wire Transfer',
    amount: 65000,
    status: 'paid',
  },
  {
    id: 'e2',
    date: '2026-11-21',
    category: 'Luxury Packaging',
    categoryAr: 'التغليف الفاخر',
    vendor: 'Atelier Box Milan',
    vendorAr: 'أتيليه بوكس ميلان',
    method: 'Corporate Card',
    amount: 14200,
    status: 'paid',
  },
  {
    id: 'e3',
    date: '2026-11-18',
    category: 'Private Client Events',
    categoryAr: 'فعاليات كبار الشخصيات',
    vendor: 'Maison Hospitality',
    vendorAr: 'دار الضيافة',
    method: 'Wire Transfer',
    amount: 22500,
    status: 'pending',
  },
];

export const INITIAL_TRANSACTIONS: TransactionRecord[] = [
  {
    id: 't1',
    invoiceNo: 'INV-2026-0842',
    date: '2026-11-25 19:42',
    customerId: 'c1',
    client: 'Noura El-Sherif',
    clientAr: 'نورة الشريف',
    channel: 'VIP Concierge',
    payment: 'Apple Pay',
    subtotal: 37280.70,
    vat: 5219.30,
    total: 42500,
    status: 'completed',
    items: [{ productId: 'p2', qty: 1, price: 16400 }],
  },
  {
    id: 't2',
    invoiceNo: 'INV-2026-0841',
    date: '2026-11-25 17:15',
    customerId: 'c2',
    client: 'Tariq El-Mansour',
    clientAr: 'طارق المنصور',
    channel: 'Boutique POS',
    payment: 'Mada / Card',
    subtotal: 26140.35,
    vat: 3659.65,
    total: 29800,
    status: 'completed',
    items: [{ productId: 'p1', qty: 1, price: 29800 }],
  },
  {
    id: 't3',
    invoiceNo: 'INV-2026-0840',
    date: '2026-11-25 14:08',
    customerId: 'c3',
    client: 'Laila El-Ghamdi',
    clientAr: 'ليلى الغامدي',
    channel: 'Boutique POS',
    payment: 'Split',
    subtotal: 14385.96,
    vat: 2014.04,
    total: 16400,
    status: 'completed',
    items: [{ productId: 'p2', qty: 1, price: 16400 }],
  },
  {
    id: 't4',
    invoiceNo: 'INV-2026-0839',
    date: '2026-11-24 21:10',
    client: 'Walk-in Client',
    clientAr: 'عميل مباشر',
    channel: 'Online Atelier',
    payment: 'Mada / Card',
    subtotal: 2982.46,
    vat: 417.54,
    total: 3400,
    status: 'pending',
    items: [{ productId: 'p4', qty: 1, price: 3400 }],
  },
];

export const INITIAL_USERS: UserRecord[] = [
  {
    id: 'u1',
    name: 'Mahmoud Elgendi',
    nameAr: 'محمود الجندي',
    email: 'm.elgendi@tala.luxury',
    role: 'Boutique Director',
    roleAr: 'مدير البوتيك',
    branch: 'Cairo Flagship',
    branchAr: 'فرع القاهرة الرئيسي',
    lastActive: 'Online now',
    status: 'active',
    permissions: ['POS', 'Inventory', 'Finance', 'Admin'],
  },
  {
    id: 'u2',
    name: 'Sara El-Otaibi',
    nameAr: 'سارة العتيبي',
    email: 's.otaibi@tala.luxury',
    role: 'Senior VIP Stylist',
    roleAr: 'مستشارة كبار الشخصيات',
    branch: 'Cairo Flagship',
    branchAr: 'فرع القاهرة الرئيسي',
    lastActive: '12m ago',
    status: 'active',
    permissions: ['POS', 'Customers'],
  },
  {
    id: 'u3',
    name: 'Omar El-Zahrani',
    nameAr: 'عمر الزهراني',
    email: 'o.zahrani@tala.luxury',
    role: 'Lead Cashier',
    roleAr: 'أمين صندوق رئيسي',
    branch: 'Alexandria Atelier',
    branchAr: 'أتيليه الإسكندرية',
    lastActive: '1h ago',
    status: 'active',
    permissions: ['POS', 'Cash Drawer'],
  },
];

export const MONTHLY_CHART_DATA = [
  { label: 'Jun', labelAr: 'يونيو', revenue: 420000, expenses: 195000 },
  { label: 'Jul', labelAr: 'يوليو', revenue: 485000, expenses: 210000 },
  { label: 'Aug', labelAr: 'أغسطس', revenue: 512000, expenses: 218000 },
  { label: 'Sep', labelAr: 'سبتمبر', revenue: 590000, expenses: 245000 },
  { label: 'Oct', labelAr: 'أكتوبر', revenue: 642000, expenses: 260000 },
  { label: 'Nov', labelAr: 'نوفمبر', revenue: 738000, expenses: 274000 },
];

export const CATEGORY_MIX_DATA = [
  { label: 'Timepieces', labelAr: 'الساعات', value: 44, color: '#D4AF70' },
  { label: 'Fine Jewelry', labelAr: 'المجوهرات', value: 26, color: '#B58B4B' },
  { label: 'Leather Goods', labelAr: 'الجلديات', value: 18, color: '#F4F0E8' },
  { label: 'Eyewear & Oud', labelAr: 'النظارات والعطور', value: 12, color: '#6E717A' },
];
