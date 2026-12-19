import crypto from 'node:crypto';
import QRCode from 'qrcode';

const verificationSecret = () => {
  const secret = process.env.CERTIFICATE_TOKEN_ENCRYPTION_KEY || process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('Une clé stable de chiffrement des certificats de 32 caractères minimum est requise.');
  return crypto.createHash('sha256').update('school-haiti:certificate-token-encryption:v1:', 'utf8').update(secret, 'utf8').digest();
};

export function encryptCertificateVerificationToken(token: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', verificationSecret(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptCertificateVerificationToken(payload: string): string {
  const [ivPart, tagPart, ciphertextPart] = payload.split('.');
  if (!ivPart || !tagPart || !ciphertextPart) throw new Error('Archive de vérification du certificat invalide.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', verificationSecret(), Buffer.from(ivPart, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

function winAnsi(value: string): string {
  const extended: Record<string, string> = {
    '€': '\\x80', '‚': '\\x82', 'ƒ': '\\x83', '„': '\\x84', '…': '\\x85',
    '†': '\\x86', '‡': '\\x87', 'ˆ': '\\x88', '‰': '\\x89', 'Š': '\\x8A',
    '‹': '\\x8B', 'Œ': '\\x8C', 'Ž': '\\x8E', '‘': '\\x91', '’': '\\x92',
    '“': '\\x93', '”': '\\x94', '•': '\\x95', '–': '\\x96', '—': '\\x97',
    '˜': '\\x98', '™': '\\x99', 'š': '\\x9A', '›': '\\x9B', 'œ': '\\x9C',
    'ž': '\\x9E', 'Ÿ': '\\x9F',
  };
  return Array.from(value).map((character) => {
    if (extended[character]) return String.fromCharCode(parseInt(extended[character].slice(2), 16));
    const code = character.codePointAt(0) || 63;
    return String.fromCharCode(code <= 255 ? code : 63);
  }).join('');
}

function pdfLiteral(value: string): string {
  return winAnsi(value.replace(/[\r\n\t]+/g, ' '))
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export type CertificatePdfData = {
  organizationName: string;
  studentName: string;
  studentNumber: string;
  certificateNumber: string;
  certificateTitle: string;
  certificateType: string;
  academicYear: string;
  issuedAt: string;
  verificationUrl: string;
  revoked: boolean;
};

export function createCertificatePdf(data: CertificatePdfData): Buffer {
  const commands: string[] = [];
  const text = (value: string, x: number, y: number, size = 12, bold = false, color = '0.12 0.20 0.15') => {
    commands.push(`BT /F${bold ? 2 : 1} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${pdfLiteral(value)}) Tj ET`);
  };
  const centered = (value: string, y: number, size = 12, bold = false, color?: string) => {
    const estimatedWidth = winAnsi(value).length * size * (bold ? 0.28 : 0.25);
    text(value, Math.max(55, (595 - estimatedWidth) / 2), y, size, bold, color);
  };

  commands.push('q 0.08 0.30 0.18 RG 3 w 35 35 525 772 re S Q');
  commands.push('q 0.62 0.70 0.64 RG 0.8 w 44 44 507 754 re S Q');
  centered(data.organizationName.toUpperCase(), 748, 15, true, '0.08 0.30 0.18');
  commands.push('q 0.08 0.30 0.18 RG 1 w 90 724 m 505 724 l S Q');
  centered(data.certificateTitle.toUpperCase(), 665, 24, true, '0.08 0.30 0.18');
  centered('CERTIFICAT OFFICIEL / SÈTIFIKA OFISYÈL', 630, 10, true, '0.35 0.40 0.36');
  centered('Il est certifié que / Li sètifye ke', 575, 15, false);
  centered(data.studentName, 525, 25, true, '0.08 0.30 0.18');
  centered('Matricule : ' + data.studentNumber, 495, 11, false);
  centered(data.certificateType, 445, 14, true);
  centered('Année scolaire / Ane akademik : ' + (data.academicYear || '—'), 405, 12, false);
  centered('Délivré le / Bay nan dat : ' + data.issuedAt, 375, 11, false);
  centered('Numéro du certificat : ' + data.certificateNumber, 340, 12, true, '0.08 0.30 0.18');

  commands.push('q 0.12 0.20 0.15 RG 1 w 75 205 m 245 205 l S Q');
  text('Signature et cachet de la direction', 75, 185, 9, false, '0.30 0.36 0.32');
  text('Vérification publique par QR code', 365, 235, 9, false, '0.30 0.36 0.32');

  const qr = QRCode.create(data.verificationUrl, { errorCorrectionLevel: 'M' });
  const qrSize = qr.modules.size;
  const moduleSize = 2.15;
  const qrX = 390;
  const qrY = 135;
  commands.push(`q 1 1 1 rg ${qrX - 5} ${qrY - 5} ${qrSize * moduleSize + 10} ${qrSize * moduleSize + 10} re f Q`);
  commands.push('q 0 0 0 rg');
  for (let row = 0; row < qrSize; row++) {
    for (let column = 0; column < qrSize; column++) {
      if (qr.modules.data[row * qrSize + column]) {
        const x = qrX + column * moduleSize;
        const y = qrY + (qrSize - row - 1) * moduleSize;
        commands.push(`${x.toFixed(2)} ${y.toFixed(2)} ${moduleSize.toFixed(2)} ${moduleSize.toFixed(2)} re f`);
      }
    }
  }
  commands.push('Q');

  if (data.revoked) {
    commands.push('q 0.75 0.10 0.10 RG 4 w 0.75 0.10 0.10 rg');
    commands.push('BT /F2 42 Tf 0.75 0.10 0.10 rg 1 0 0 1 145 420 Tm (REVOQUE) Tj ET');
    commands.push('Q');
  }
  centered('Document généré par School Haïti', 75, 8, false, '0.45 0.48 0.45');

  const stream = Buffer.from(commands.join('\n'), 'latin1');
  const bodies: Buffer[] = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 'latin1'),
    Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>', 'latin1'),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', 'latin1'),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>', 'latin1'),
    Buffer.concat([Buffer.from(`<< /Length ${stream.length} >>\nstream\n`, 'latin1'), stream, Buffer.from('\nendstream', 'latin1')]),
  ];
  const header = Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary');
  const parts: Buffer[] = [header];
  const offsets: number[] = [];
  let offset = header.length;
  bodies.forEach((body, index) => {
    offsets.push(offset);
    const object = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1'),
    ]);
    parts.push(object);
    offset += object.length;
  });
  const xrefOffset = offset;
  let xref = `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n`;
  for (const itemOffset of offsets) xref += String(itemOffset).padStart(10, '0') + ' 00000 n \n';
  xref += `trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  parts.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(parts);
}
