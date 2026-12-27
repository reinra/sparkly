import { z } from 'zod';
import { readFileSync, writeFileSync, existsSync, renameSync, rmSync } from 'fs';
import { randomUUID } from 'node:crypto';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  VirtualCurtainLayoutSettingsSchema,
  VirtualDeviceLedCountSchema,
  VirtualDeviceLayoutSettingsSchema,
} from '@sparkly/common';
import {
  VIRTUAL_DEVICE_LED_COUNT,
  VIRTUAL_DEVICE_KINDS,
  type VirtualDeviceKind,
  type VirtualLayoutUpdate,
} from '@sparkly/common/virtual-device';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Detect if running in Bun bundled executable
const isBundledExecutable =
  typeof process !== 'undefined' && (process.execPath?.includes('sparkly') || process.argv[0]?.includes('sparkly'));

// Define config schema with Zod
const ConfigSchema = z.object({
  device: z
    .array(
      z.object({
        ip: z.string().ip(),
      })
    )
    .default([]),
  virtual_device: z.boolean().default(false),
  virtual_device_kind: z.enum(VIRTUAL_DEVICE_KINDS).default('string'),
  virtual_device_led_count: VirtualDeviceLedCountSchema.default(VIRTUAL_DEVICE_LED_COUNT.default),
  virtual_device_layout: VirtualDeviceLayoutSettingsSchema.optional(),
  virtual_curtain_layout: VirtualCurtainLayoutSettingsSchema.optional(),
});

export type Config = z.infer<typeof ConfigSchema>;

export function getConfigPath(): string {
  return isBundledExecutable ? join(process.cwd(), 'config.toml') : join(__dirname, '../../..', 'config.toml');
}

export function loadConfig(): Config {
  const configPath = getConfigPath();

  if (!existsSync(configPath)) {
    // No config file yet — start with an empty device list.
    // Devices can be added at runtime via the UI.
    return ConfigSchema.parse({});
  }

  const configContent = readFileSync(configPath, 'utf-8');
  const parsedToml = parseToml(configContent);
  return ConfigSchema.parse(parsedToml);
}

export function setVirtualDeviceInConfig(device: { kind: VirtualDeviceKind; ledCount: number } | null): void {
  const configPath = getConfigPath();
  const parsed = existsSync(configPath) ? parseToml(readFileSync(configPath, 'utf-8')) : {};
  if (device !== null) {
    parsed.virtual_device = true;
    parsed.virtual_device_kind = device.kind;
    parsed.virtual_device_led_count = device.ledCount;
  } else {
    delete parsed.virtual_device;
    delete parsed.virtual_device_kind;
    delete parsed.virtual_device_led_count;
  }
  writeConfigAtomically(configPath, stringifyToml(parsed));
}

export function saveVirtualDeviceLayout(update: VirtualLayoutUpdate): void {
  const configPath = getConfigPath();
  const parsed = existsSync(configPath) ? parseToml(readFileSync(configPath, 'utf-8')) : {};
  if ('curtain_settings' in update) {
    parsed.virtual_curtain_layout = { ...update.curtain_settings };
  } else {
    parsed.virtual_device_layout = { ...update.settings };
  }
  writeConfigAtomically(configPath, stringifyToml(parsed));
}

function writeConfigAtomically(configPath: string, contents: string): void {
  const tempPath = `${configPath}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tempPath, contents, 'utf-8');
    renameSync(tempPath, configPath);
  } catch (error) {
    try {
      rmSync(tempPath, { force: true });
    } catch {
      // Preserve the original save error if the temporary file cannot be removed.
    }
    throw error;
  }
}

/**
 * Add a device entry to config.toml.
 * Reads the current config, appends the new device, and writes back using smol-toml.
 */
export function addDeviceToConfig(ip: string): void {
  const configPath = getConfigPath();
  const parsed: Record<string, unknown> = existsSync(configPath)
    ? (parseToml(readFileSync(configPath, 'utf-8')) as Record<string, unknown>)
    : {};

  const devices = (parsed.device ?? []) as Array<{ ip: string }>;
  devices.push({ ip });
  parsed.device = devices;

  writeFileSync(configPath, stringifyToml(parsed), 'utf-8');
}

/**
 * Remove a device entry from config.toml by IP address.
 * Reads the current config, filters out the matching device, and writes back.
 */
export function removeDeviceFromConfig(ip: string): void {
  const configPath = getConfigPath();
  if (!existsSync(configPath)) return;
  const parsed = parseToml(readFileSync(configPath, 'utf-8')) as Record<string, unknown>;

  const devices = (parsed.device ?? []) as Array<{ ip: string }>;
  parsed.device = devices.filter((d) => d.ip !== ip);

  writeFileSync(configPath, stringifyToml(parsed), 'utf-8');
}
