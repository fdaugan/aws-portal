/** Commercial AWS regions offered in the region pickers. */
/** The shape of a region name: eu-west-3, us-gov-west-1, cn-north-1. */
export const REGION_NAME = /^[a-z]{2}(?:-[a-z]+)+-\d+$/

export const isRegionName = (value: unknown): value is string => typeof value === 'string' && REGION_NAME.test(value)

/** `country`: the ISO 3166 code of the country the region is in, for its flag. */
export const REGIONS: { id: string; label: string; country: string }[] = [
  { id: 'us-east-1', label: 'US East (N. Virginia)', country: 'US' },
  { id: 'us-east-2', label: 'US East (Ohio)', country: 'US' },
  { id: 'us-west-1', label: 'US West (N. California)', country: 'US' },
  { id: 'us-west-2', label: 'US West (Oregon)', country: 'US' },
  { id: 'af-south-1', label: 'Africa (Cape Town)', country: 'ZA' },
  { id: 'ap-east-1', label: 'Asia Pacific (Hong Kong)', country: 'HK' },
  { id: 'ap-south-1', label: 'Asia Pacific (Mumbai)', country: 'IN' },
  { id: 'ap-south-2', label: 'Asia Pacific (Hyderabad)', country: 'IN' },
  { id: 'ap-southeast-1', label: 'Asia Pacific (Singapore)', country: 'SG' },
  { id: 'ap-southeast-2', label: 'Asia Pacific (Sydney)', country: 'AU' },
  { id: 'ap-southeast-3', label: 'Asia Pacific (Jakarta)', country: 'ID' },
  { id: 'ap-southeast-4', label: 'Asia Pacific (Melbourne)', country: 'AU' },
  { id: 'ap-northeast-1', label: 'Asia Pacific (Tokyo)', country: 'JP' },
  { id: 'ap-northeast-2', label: 'Asia Pacific (Seoul)', country: 'KR' },
  { id: 'ap-northeast-3', label: 'Asia Pacific (Osaka)', country: 'JP' },
  { id: 'ca-central-1', label: 'Canada (Central)', country: 'CA' },
  { id: 'ca-west-1', label: 'Canada West (Calgary)', country: 'CA' },
  { id: 'eu-central-1', label: 'Europe (Frankfurt)', country: 'DE' },
  { id: 'eu-central-2', label: 'Europe (Zurich)', country: 'CH' },
  { id: 'eu-west-1', label: 'Europe (Ireland)', country: 'IE' },
  { id: 'eu-west-2', label: 'Europe (London)', country: 'GB' },
  { id: 'eu-west-3', label: 'Europe (Paris)', country: 'FR' },
  { id: 'eu-south-1', label: 'Europe (Milan)', country: 'IT' },
  { id: 'eu-south-2', label: 'Europe (Spain)', country: 'ES' },
  { id: 'eu-north-1', label: 'Europe (Stockholm)', country: 'SE' },
  { id: 'il-central-1', label: 'Israel (Tel Aviv)', country: 'IL' },
  { id: 'me-south-1', label: 'Middle East (Bahrain)', country: 'BH' },
  { id: 'me-central-1', label: 'Middle East (UAE)', country: 'AE' },
  { id: 'sa-east-1', label: 'South America (São Paulo)', country: 'BR' },
]

/** The flag emoji of a region's country: two regional indicator letters (Windows shows them as the two letters). */
export function regionFlag(id: string): string | undefined {
  const country = REGIONS.find((r) => r.id === id)?.country
  return country ? String.fromCodePoint(...[...country].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : undefined
}

/** A region as the region lists show it: its flag, id and name. */
export function regionTitle(region: { id: string; label: string }): string {
  const flag = regionFlag(region.id)
  return `${flag ? `${flag} ` : ''}${region.id} — ${region.label}`
}
