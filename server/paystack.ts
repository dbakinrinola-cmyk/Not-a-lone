import crypto from 'node:crypto';

export interface PaystackInitParams {
  email: string;
  amountKobo: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
}

export interface PaystackInitResponse {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export interface PaystackVerifyResponse {
  id: number | string;
  status: string;
  reference: string;
  amount: number;
  currency: string;
  channel?: string;
  gateway_response?: string;
  paid_at?: string | null;
  customer?: {
    email?: string;
  };
}

function getPaystackApiBase(): string {
  const configured = process.env.PAYSTACK_API_BASE?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return 'https://api.paystack.co';
}

export function isPaystackConfigured(): boolean {
  return Boolean(process.env.PAYSTACK_SECRET_KEY?.trim());
}

function getSecretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key) {
    throw new Error('PAYSTACK_NOT_CONFIGURED');
  }
  return key;
}

export async function initializePaystackTransaction(
  params: PaystackInitParams
): Promise<PaystackInitResponse> {
  const secretKey = getSecretKey();
  const baseUrl = getPaystackApiBase();

  const response = await fetch(`${baseUrl}/transaction/initialize`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: params.email,
      amount: params.amountKobo,
      currency: params.currency,
      reference: params.reference,
      callback_url: params.callbackUrl,
      metadata: params.metadata,
    }),
  });

  const payload = (await response.json()) as {
    status: boolean;
    message?: string;
    data?: PaystackInitResponse;
  };

  if (!response.ok || !payload.status || !payload.data?.authorization_url) {
    throw new Error(payload.message || 'Paystack transaction initialization failed');
  }

  return payload.data;
}

export async function verifyPaystackTransaction(
  reference: string
): Promise<PaystackVerifyResponse> {
  const secretKey = getSecretKey();
  const baseUrl = getPaystackApiBase();

  const response = await fetch(
    `${baseUrl}/transaction/verify/${encodeURIComponent(reference)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
    }
  );

  const payload = (await response.json()) as {
    status: boolean;
    message?: string;
    data?: PaystackVerifyResponse;
  };

  if (!response.ok || !payload.status || !payload.data) {
    throw new Error(payload.message || 'Paystack transaction verification failed');
  }

  return payload.data;
}

export function verifyPaystackWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined
): boolean {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey || !signatureHeader) {
    return false;
  }

  const expectedHash = crypto
    .createHmac('sha512', secretKey)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHash, 'utf8');
  const receivedBuf = Buffer.from(signatureHeader.trim(), 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}
