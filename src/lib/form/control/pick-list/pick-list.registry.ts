import { PickListColumn, PickListDefinition } from './pick-list.types';

const PARTY = (singular: string, plural: string, numberKey: string): PickListDefinition => ({
  singular,
  plural,
  nameLabel: 'Name',
  columns: [
    { key: `detail.${numberKey}`, label: 'Number', underName: true },
    { key: 'detail.companyName', label: 'Company', width: 'minmax(0, 0.6fr)' },
    { key: 'phone', label: 'Phone', width: '140px' }
  ],
  filters: [
    { key: `detail.${numberKey}`, label: 'Number', operator: 'like' },
    { key: 'detail.companyName', label: 'Company', operator: 'like' },
    { key: 'phone', label: 'Phone', operator: 'like' }
  ]
});

/** A numbered document, latest first: whose it is, when, and how much. `total` is left out where the document carries no money. */
const DOCUMENT = (singular: string, plural: string, include: string[], columns: PickListColumn[]): PickListDefinition => ({
  singular,
  plural,
  nameLabel: 'Number',
  include,
  columns,
  latestBy: columns.find((column) => column.format === 'date')?.key
});
const PARTY_WIDTH = 'minmax(0, 1.4fr)';
const ON = (key: string): PickListColumn => ({ key, label: 'Date', format: 'date', width: '110px' });
const TOTAL = (key: string): PickListColumn => ({ key, label: 'Total', format: 'money', width: '140px' });

/**
 * Richer columns and filters per list URL (without its query string), so the forms need no change.
 * Only fields the API's transformer returns and filters its repository declares searchable belong here:
 * an undeclared filter is refused by the server.
 */
const DEFINITIONS: Record<string, PickListDefinition> = {
  '/product-skus': {
    singular: 'product',
    plural: 'products',
    nameLabel: 'Product',
    include: ['price', 'stock', 'product.category'],
    columns: [
      { key: 'barcode', label: 'Barcode', underName: true },
      { key: 'product.category.name', label: 'Category', width: '130px' },
      { key: 'price.price', label: 'Price', format: 'money', width: '110px' },
      { key: 'stock.totalQuantity', label: 'Stock', format: 'stock', width: '120px' }
    ],
    filters: [
      { key: 'product.categoryId', label: 'Category', type: 'entity', url: '/categories' },
      { key: 'barcode', label: 'Barcode', operator: 'like' }
    ]
  },
  '/products': {
    singular: 'product',
    plural: 'products',
    nameLabel: 'Product',
    include: ['category'],
    columns: [
      { key: 'genericName', label: 'Generic name', underName: true },
      { key: 'category.name', label: 'Category', width: '180px' }
    ],
    filters: [{ key: 'categoryId', label: 'Category', type: 'entity', url: '/categories' }]
  },
  '/customers': PARTY('customer', 'customers', 'customerNumber'),
  '/vendors': PARTY('vendor', 'vendors', 'vendorNumber'),
  '/ledger-accounts': {
    singular: 'account',
    plural: 'accounts',
    nameLabel: 'Account',
    include: ['accountingType'],
    // The name the boxes show already carries the code: "Cash (AST-000001)".
    columns: [{ key: 'accountingType.name', label: 'Type', width: '180px' }],
    filters: [
      { key: 'typeId', label: 'Type', type: 'entity', url: '/accounting-types' },
      { key: 'code', label: 'Code', operator: 'like' }
    ]
  },
  '/sales-orders': DOCUMENT('sale order', 'sale orders', ['customer'], [
    { key: 'customerName', orKey: 'customer.name', label: 'Customer', width: PARTY_WIDTH },
    ON('orderedAt'),
    TOTAL('grandTotal')
  ]),
  '/purchase-orders': DOCUMENT('purchase order', 'purchase orders', ['vendor'], [
    { key: 'vendor.name', label: 'Vendor', width: PARTY_WIDTH },
    ON('orderedAt'),
    TOTAL('grandTotal')
  ]),
  '/delivery-notes': DOCUMENT('delivery note', 'delivery notes', ['customer'], [
    { key: 'customer.name', label: 'Customer', width: PARTY_WIDTH },
    ON('deliveredAt')
  ]),
  '/receive-notes': DOCUMENT('receive note', 'receive notes', ['vendor'], [
    { key: 'vendor.name', label: 'Vendor', width: PARTY_WIDTH },
    ON('receivedAt')
  ]),
  '/visits': DOCUMENT('visit', 'visits', ['patient'], [
    { key: 'patient.name', label: 'Patient', width: PARTY_WIDTH },
    ON('visitedAt'),
    TOTAL('grandTotal')
  ]),
  // Invoices, bills and memos share this list. A sale without a customer has the name typed on its order, if any.
  '/invoices': DOCUMENT('document', 'documents', ['party', 'invoiceable'], [
    { key: 'party.name', orKey: 'invoiceable.customerName', label: 'Customer or vendor', width: PARTY_WIDTH },
    ON('invoiceDate'),
    TOTAL('total')
  ]),
  '/batches': {
    singular: 'batch',
    plural: 'batches',
    nameLabel: 'Batch',
    orderBy: 'expiryDate',
    columns: [
      { key: 'expiryDate', label: 'Expiry', format: 'date', width: '130px' },
      { key: 'availableQty', label: 'Quantity left', format: 'stock', width: '130px' }
    ]
  }
};

/** The definition for a list URL; an unknown list gets readable words from its path and the name column only. */
export function pickListDefinition(url: string): PickListDefinition {
  const path = url.split('?')[0].replace(/\/$/, '');
  const known = DEFINITIONS[path];
  if (known) return known;
  const plural = (path.split('/').pop() || 'options').replace(/[-_]/g, ' ');
  return { plural, singular: plural.replace(/ies$/, 'y').replace(/([^s])s$/, '$1') };
}

/** The form's own limits that can be said in plain words. The others are left out, never shown as raw names. */
export function fixedLimitsInWords(url: string, params: Record<string, string | string[] | null | undefined> | null, plural: string): string[] {
  const words: string[] = [];
  const flags = new URLSearchParams(url.split('?')[1] ?? '');
  if (flags.get('exclude_inactive') === '1') words.push(`Active ${plural} only`);
  if (flags.get('active_products_only') === '1') words.push('Active products only');
  const customerType = flags.get('customer_type');
  if (customerType) words.push(`${customerType[0].toUpperCase()}${customerType.slice(1)} prices`);
  const types = params?.['accountingType.name'];
  if (types?.length) words.push(`${[types].flat().join(', ')} accounts`);
  if (params?.['skuId'] || params?.['sku_id']) words.push('The chosen product');
  return words;
}
