export type ServiceCode = 'SERVICE_1' | 'SERVICE_2' | 'SERVICE_3';

export type AllocationRoleType = 'MANDATORY' | 'ROTATING';

export interface ServiceSeedConfig {
  id: number;
  code: ServiceCode;
  name: string;
  description: string;
  requiredProviders: number;
  mandatoryProviderIds: readonly number[];
  rotatingProviderIds: readonly number[];
}

export interface ProviderSeedConfig {
  id: number;
  code: string;
  name: string;
  email: string;
  servicesOffered: readonly ServiceCode[];
}

export const MONTHLY_LEAD_QUOTA = 10;
export const SUBSCRIPTION_PRICE_INR = 999;
export const TEST_TOOLS_COOKIE_NAME = 'prowider_test_session';

export const SERVICES_CONFIG: readonly ServiceSeedConfig[] = [
  {
    id: 1,
    code: 'SERVICE_1',
    name: 'Service 1',
    description:
      'Mandatory assignment to Provider 1 plus two fair-rotation providers from Providers 2, 3, and 4.',
    requiredProviders: 3,
    mandatoryProviderIds: [1],
    rotatingProviderIds: [2, 3, 4],
  },
  {
    id: 2,
    code: 'SERVICE_2',
    name: 'Service 2',
    description:
      'Mandatory assignment to Provider 5 plus two fair-rotation providers from Providers 6, 7, and 8.',
    requiredProviders: 3,
    mandatoryProviderIds: [5],
    rotatingProviderIds: [6, 7, 8],
  },
  {
    id: 3,
    code: 'SERVICE_3',
    name: 'Service 3',
    description:
      'Mandatory assignment to Providers 1 and 4 plus one fair-rotation provider from Providers 2, 3, 5, 6, 7, and 8.',
    requiredProviders: 3,
    mandatoryProviderIds: [1, 4],
    rotatingProviderIds: [2, 3, 5, 6, 7, 8],
  },
] as const;

export const PROVIDERS_CONFIG: readonly ProviderSeedConfig[] = [
  {
    id: 1,
    code: 'PROVIDER_1',
    name: 'Provider 1',
    email: 'provider1@prowider.demo',
    servicesOffered: ['SERVICE_1', 'SERVICE_3'],
  },
  {
    id: 2,
    code: 'PROVIDER_2',
    name: 'Provider 2',
    email: 'provider2@prowider.demo',
    servicesOffered: ['SERVICE_1', 'SERVICE_3'],
  },
  {
    id: 3,
    code: 'PROVIDER_3',
    name: 'Provider 3',
    email: 'provider3@prowider.demo',
    servicesOffered: ['SERVICE_1', 'SERVICE_3'],
  },
  {
    id: 4,
    code: 'PROVIDER_4',
    name: 'Provider 4',
    email: 'provider4@prowider.demo',
    servicesOffered: ['SERVICE_1', 'SERVICE_3'],
  },
  {
    id: 5,
    code: 'PROVIDER_5',
    name: 'Provider 5',
    email: 'provider5@prowider.demo',
    servicesOffered: ['SERVICE_2', 'SERVICE_3'],
  },
  {
    id: 6,
    code: 'PROVIDER_6',
    name: 'Provider 6',
    email: 'provider6@prowider.demo',
    servicesOffered: ['SERVICE_2', 'SERVICE_3'],
  },
  {
    id: 7,
    code: 'PROVIDER_7',
    name: 'Provider 7',
    email: 'provider7@prowider.demo',
    servicesOffered: ['SERVICE_2', 'SERVICE_3'],
  },
  {
    id: 8,
    code: 'PROVIDER_8',
    name: 'Provider 8',
    email: 'provider8@prowider.demo',
    servicesOffered: ['SERVICE_2', 'SERVICE_3'],
  },
] as const;

export function formatServiceLabel(code: string): string {
  switch (code) {
    case 'SERVICE_1':
      return 'Service 1';
    case 'SERVICE_2':
      return 'Service 2';
    case 'SERVICE_3':
      return 'Service 3';
    default:
      return code;
  }
}
