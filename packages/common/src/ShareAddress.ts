export const SHARE_ADDRESS_PATH = '/_sparkly/share-addresses';

export enum ShareServerMode {
  Development = 'development',
  Preview = 'preview',
  Production = 'production',
}

export interface ShareAddresses {
  mode: ShareServerMode;
  loopbackOnly: boolean;
  /** URL hostnames for non-loopback IPs, with brackets around IPv6 addresses. */
  addresses: string[];
}

interface NetworkAddress {
  /** Numeric IP address, without brackets for IPv6. */
  address: string;
  internal: boolean;
  scopeid?: number;
}

/** Accepts a URL hostname or a numeric address returned by the listener. */
export function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$|\.$/g, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    /^(?:::ffff:)?127(?:\.\d{1,3}){3}$/.test(host) ||
    /^::ffff:7f[\da-f]{2}:[\da-f]{1,4}$/.test(host)
  );
}

/** Returns the shareable URL hostnames covered by the listener's numeric IP address. */
function getShareHostnames(address: string, getInterfaces: () => NetworkAddress[]): string[] {
  if (address !== '::' && address !== '0.0.0.0') {
    if (address.includes('%') || /^fe[89ab][\da-f]:/i.test(address)) return [];
    return [address.includes(':') ? `[${address}]` : address];
  }

  const ipv4 = new Set<string>();
  const ipv6 = new Set<string>();
  for (const entry of getInterfaces()) {
    if (entry.internal || isLoopbackHostname(entry.address)) continue;
    if (!entry.address.includes(':')) {
      ipv4.add(entry.address);
    } else if (
      address === '::' &&
      !entry.scopeid &&
      !entry.address.includes('%') &&
      !/^fe[89ab][\da-f]:/i.test(entry.address)
    ) {
      ipv6.add(`[${entry.address}]`);
    }
  }
  return [...Array.from(ipv4).sort(), ...Array.from(ipv6).sort()];
}

export function getShareAddresses(
  mode: ShareServerMode,
  /** Numeric IP address of the listening socket. */
  listenerAddress: string,
  /** Numeric IP address of the client socket. */
  remoteAddress: string | undefined,
  getInterfaces: () => NetworkAddress[]
): ShareAddresses {
  const loopbackOnly = isLoopbackHostname(listenerAddress);
  const localClient = isLoopbackHostname(remoteAddress ?? '');
  const addresses = !loopbackOnly && localClient ? getShareHostnames(listenerAddress, getInterfaces) : [];
  return { mode, loopbackOnly, addresses };
}
