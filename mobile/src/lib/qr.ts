export interface ParsedUpiQr {
  recipientIdentifier: string;
  recipientName?: string;
  amount?: number;
  note?: string;
}

export function buildUpiQrUri(
  upiId: string,
  name: string,
  amount?: number,
  note?: string
): string {
  const params = new URLSearchParams({
    pa: upiId.trim(),
    pn: name.trim(),
    cu: 'INR',
  });
  if (amount !== undefined && Number.isFinite(amount) && amount > 0) {
    params.set('am', amount.toFixed(2));
  }
  if (note && note.trim()) {
    params.set('tn', note.trim());
  }
  return `upi://pay?${params.toString()}`;
}

export function parseUpiQrPayload(rawInput: string): ParsedUpiQr {
  const raw = rawInput.trim();
  if (!raw) {
    throw new Error('QR payload is empty');
  }

  if (raw.toLowerCase().startsWith('upi://')) {
    const queryIdx = raw.indexOf('?');
    if (queryIdx < 0) {
      throw new Error('Invalid UPI QR link: missing parameters');
    }
    const params = new URLSearchParams(raw.slice(queryIdx + 1));
    const pa = (params.get('pa') ?? '').trim();
    if (!pa) {
      throw new Error('UPI QR code does not contain a payee address (pa)');
    }
    const pn = (params.get('pn') ?? '').trim() || undefined;
    const rawAmount = params.get('am');
    const parsedAmount = rawAmount ? Number(rawAmount) : undefined;
    const tn = (params.get('tn') ?? '').trim() || undefined;
    return {
      recipientIdentifier: pa,
      recipientName: pn,
      amount:
        parsedAmount !== undefined && Number.isFinite(parsedAmount) && parsedAmount >= 1
          ? parsedAmount
          : undefined,
      note: tn,
    };
  }

  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const id =
        String(parsed.pa ?? parsed.upiId ?? parsed.phone ?? '').trim();
      if (!id) {
        throw new Error('Missing payee identifier in QR JSON');
      }
      const rawAm = parsed.am ?? parsed.amount;
      const numAm = rawAm !== undefined ? Number(rawAm) : undefined;
      return {
        recipientIdentifier: id,
        recipientName:
          parsed.pn || parsed.name ? String(parsed.pn ?? parsed.name).trim() : undefined,
        amount:
          numAm !== undefined && Number.isFinite(numAm) && numAm >= 1 ? numAm : undefined,
        note: parsed.tn || parsed.note ? String(parsed.tn ?? parsed.note).trim() : undefined,
      };
    } catch {
      throw new Error('Invalid JSON QR payload');
    }
  }

  if (/^(\+91)?\d{10}$/.test(raw) || /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(raw)) {
    const cleaned = raw.startsWith('+91') ? raw.slice(3) : raw;
    return { recipientIdentifier: cleaned };
  }

  throw new Error('Unrecognized QR code. Scan a ReconPay / UPI QR code.');
}
