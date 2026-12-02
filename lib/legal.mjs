/**
 * PakkaBill — DT-01 Revision: versioned legal / tax wording (phase 4).
 *
 * All legal and tax language on documents comes from THIS reviewed, versioned
 * register — never from automatic conclusions drawn out of incomplete business
 * data. The default document carries no GST claim of any kind. Statutory
 * wording exists only for the tax-invoice path, which requires a verified GST
 * configuration. PakkaBill is not a tax-advisory or tax-filing application.
 */
export const LEGAL_REGISTER = [
  {
    id: 'W-001',
    version: 1,
    effectiveFrom: '2026-11-05',
    reviewedOn: '2026-11-05',
    docTypes: ['sales_bill', 'payment_receipt', 'advance_payment_receipt', 'quotation'],
    text: 'This document records the provision of services by the service provider named above. ' +
      'It is not a tax invoice. No tax conclusion should be drawn from this document; tax obligations ' +
      'depend on the service provider’s complete financial position.',
    sourceNote: 'PakkaBill legal register (internal review). Not tax advice.',
  },
  {
    id: 'W-002',
    version: 1,
    effectiveFrom: '2026-11-05',
    reviewedOn: '2026-11-05',
    docTypes: ['quotation'],
    text: 'This is an estimate provided before payment. It is not a bill and not proof of payment.',
    sourceNote: 'Product rule DT-01-CR-009.',
  },
  {
    id: 'W-003',
    version: 1,
    effectiveFrom: '2026-11-05',
    reviewedOn: '2026-11-05',
    docTypes: ['tax_invoice'],
    text: 'Tax invoice issued under the service provider’s registered GST configuration. ' +
      'Tax rates and amounts are as declared by the service provider’s verified tax settings.',
    sourceNote: 'Statutory wording placeholder — must be reviewed against the applicable GST rules ' +
      'and the service provider’s registration before production use.',
  },
  {
    id: 'W-004',
    version: 1,
    effectiveFrom: '2026-11-05',
    reviewedOn: '2026-11-05',
    docTypes: ['sales_bill', 'payment_receipt', 'advance_payment_receipt', 'quotation', 'tax_invoice'],
    text: 'Generated on PakkaBill, a documentation platform. PakkaBill is not a party to this transaction.',
    sourceNote: 'Brand-role clarity requirement (DT-01 Revision phase 2.1).',
  },
];

/** All active wording for a document type, as of `onDate` (local ISO yyyy-mm-dd). */
export function wordingFor(docType, onDate = new Date().toLocaleDateString('en-CA')) {
  return LEGAL_REGISTER.filter((w) => w.docTypes.includes(docType) && w.effectiveFrom <= onDate);
}
