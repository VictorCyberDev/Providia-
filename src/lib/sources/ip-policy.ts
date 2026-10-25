/**
 * Which IP addresses may a server-side fetch ever connect to? Pure, offline, exhaustive on purpose.
 * Policy: only global unicast addresses. Everything reserved, private, loopback, link-local (including the cloud
 * metadata address 169.254.169.254), multicast, documentation, benchmarking, CGNAT, and every IPv6 form that merely
 * wraps an IPv4 address (IPv4-mapped, NAT64, 6to4, IPv4-compatible) is judged by the IPv4 address inside it.
 */

export function parseIPv4(s: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((n) => n > 255)) return null;
  // Leading zeros are octal in some resolvers and decimal in others: refuse the ambiguity.
  if (m.slice(1).some((p) => p.length > 1 && p.startsWith("0"))) return null;
  return ((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0;
}

/** Parse an IPv6 literal into eight 16-bit groups. Zone ids ("%eth0") are rejected. */
export function parseIPv6(input: string): number[] | null {
  let s = input.trim();
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  if (!s || s.includes("%") || !s.includes(":")) return null;
  let tail: number[] = [];
  const lastColon = s.lastIndexOf(":");
  const maybeV4 = s.slice(lastColon + 1);
  if (maybeV4.includes(".")) {
    const v4 = parseIPv4(maybeV4);
    if (v4 === null) return null;
    tail = [v4 >>> 16, v4 & 0xffff];
    s = s.slice(0, lastColon + 1) + "0:0";
  }
  const dbl = s.split("::");
  if (dbl.length > 2) return null;
  const toGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const out: number[] = [];
    for (const g of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };
  const head = toGroups(dbl[0]!);
  if (!head) return null;
  let groups: number[];
  if (dbl.length === 2) {
    const rest = toGroups(dbl[1]!);
    if (!rest) return null;
    const fill = 8 - head.length - rest.length;
    if (fill < 1) return null;
    groups = [...head, ...new Array<number>(fill).fill(0), ...rest];
  } else {
    groups = head;
  }
  if (groups.length !== 8) return null;
  if (tail.length) {
    groups[6] = tail[0]!;
    groups[7] = tail[1]!;
  }
  return groups;
}

const V4_BLOCKS: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

function v4Blocked(n: number): boolean {
  return V4_BLOCKS.some(([base, bits]) => {
    const b = parseIPv4(base)!;
    const mask = (0xffffffff << (32 - bits)) >>> 0;
    return ((n & mask) >>> 0) === ((b & mask) >>> 0);
  });
}

function v6Blocked(g: number[]): boolean {
  const [a, b, c, d, e, f, g6, h] = g as [number, number, number, number, number, number, number, number];
  const embedded = (hi: number, lo: number) => v4Blocked(((hi << 16) | lo) >>> 0);
  const first5Zero = a === 0 && b === 0 && c === 0 && d === 0 && e === 0;
  if (first5Zero && f === 0 && g6 === 0 && (h === 0 || h === 1)) return true; // :: and ::1
  if (first5Zero && f === 0xffff) return embedded(g6, h); // IPv4-mapped ::ffff:a.b.c.d
  if (first5Zero && f === 0) return true; // IPv4-compatible ::a.b.c.d (deprecated): never a legitimate target
  if (a === 0x64 && b === 0xff9b && c === 0 && d === 0 && e === 0 && f === 0) return embedded(g6, h); // NAT64 64:ff9b::/96
  if (a === 0x64 && b === 0xff9b && c === 1) return true; // 64:ff9b:1::/48 local-use NAT64
  if (a === 0x2002) return embedded(b, c); // 6to4 embeds the v4 address in bits 16-47
  if (a === 0x2001 && b === 0) return true; // Teredo
  if (a === 0x2001 && b < 0x200) return true; // 2001::/23 IETF protocol assignments
  if (a === 0x2001 && b === 0xdb8) return true; // documentation
  if ((a & 0xe000) !== 0x2000) return true; // anything outside global unicast 2000::/3
  return false;
}

/** True when the address must never be connected to. Unparseable input is blocked (fail closed). */
export function isBlockedIp(address: string): boolean {
  const v4 = parseIPv4(address);
  if (v4 !== null) return v4Blocked(v4);
  const v6 = parseIPv6(address);
  if (v6) return v6Blocked(v6);
  return true;
}
