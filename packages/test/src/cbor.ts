/**
 * A deliberately small CBOR codec for the worker control channel.
 *
 * The Rust side uses `ciborium`, whose output is definite-length CBOR. The
 * protocol only needs maps, arrays, text, unsigned integers, booleans, null,
 * and 64-bit floats; keeping the codec small makes it auditable and avoids a
 * second serialization library in the worker.
 */

export class CborError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CborError";
  }
}

const MAX_UINT32 = 0xffff_ffff;
const MAX_SAFE_INTEGER = BigInt(Number.MAX_SAFE_INTEGER);

export function encodeCbor(value: unknown): Buffer {
  const writer = new CborWriter();
  writer.writeValue(value);
  return writer.finish();
}

export function decodeCbor(bytes: Uint8Array): unknown {
  const reader = new CborReader(bytes);
  const value = reader.readValue();
  if (reader.offset !== bytes.length) {
    throw new CborError(`CBOR payload has ${bytes.length - reader.offset} trailing bytes`);
  }
  return value;
}

class CborWriter {
  private readonly chunks: Buffer[] = [];

  finish(): Buffer {
    return Buffer.concat(this.chunks);
  }

  writeValue(value: unknown): void {
    if (value === null) {
      this.writeSimple(22);
      return;
    }
    if (value === undefined) {
      this.writeSimple(23);
      return;
    }
    if (value === false) {
      this.writeSimple(20);
      return;
    }
    if (value === true) {
      this.writeSimple(21);
      return;
    }
    if (typeof value === "number") {
      this.writeNumber(value);
      return;
    }
    if (typeof value === "bigint") {
      if (value < 0n) {
        this.writeArgument(1, -1n - value);
      } else {
        this.writeArgument(0, value);
      }
      return;
    }
    if (typeof value === "string") {
      const bytes = Buffer.from(value, "utf8");
      this.writeArgument(3, BigInt(bytes.length));
      this.chunks.push(bytes);
      return;
    }
    if (Array.isArray(value)) {
      this.writeArgument(4, BigInt(value.length));
      for (const item of value) {
        this.writeValue(item);
      }
      return;
    }
    if (value instanceof Uint8Array) {
      this.writeArgument(2, BigInt(value.byteLength));
      this.chunks.push(Buffer.from(value));
      return;
    }
    if (typeof value === "object") {
      const entries = Object.entries(value as Record<string, unknown>).filter(
        ([, item]) => item !== undefined,
      );
      this.writeArgument(5, BigInt(entries.length));
      for (const [key, item] of entries) {
        this.writeValue(key);
        this.writeValue(item);
      }
      return;
    }
    throw new CborError(`cannot encode ${typeof value} as CBOR`);
  }

  private writeNumber(value: number): void {
    if (!Number.isFinite(value)) {
      throw new CborError(`cannot encode non-finite number ${value} as CBOR`);
    }
    if (Number.isInteger(value)) {
      if (value >= 0) {
        this.writeArgument(0, BigInt(value));
      } else {
        this.writeArgument(1, BigInt(-1 - value));
      }
      return;
    }

    const bytes = Buffer.alloc(9);
    bytes[0] = 0xfb;
    bytes.writeDoubleBE(value, 1);
    this.chunks.push(bytes);
  }

  private writeSimple(value: number): void {
    this.chunks.push(Buffer.from([0xe0 | value]));
  }

  private writeArgument(major: number, argument: bigint): void {
    if (argument < 0n) {
      throw new CborError("CBOR argument cannot be negative");
    }
    const prefix = major << 5;
    if (argument < 24n) {
      this.chunks.push(Buffer.from([prefix | Number(argument)]));
      return;
    }
    if (argument <= 0xffn) {
      this.chunks.push(Buffer.from([prefix | 24, Number(argument)]));
      return;
    }
    if (argument <= 0xffffn) {
      const bytes = Buffer.alloc(3);
      bytes[0] = prefix | 25;
      bytes.writeUInt16BE(Number(argument), 1);
      this.chunks.push(bytes);
      return;
    }
    if (argument <= 0xffff_ffffn) {
      const bytes = Buffer.alloc(5);
      bytes[0] = prefix | 26;
      bytes.writeUInt32BE(Number(argument), 1);
      this.chunks.push(bytes);
      return;
    }
    const bytes = Buffer.alloc(9);
    bytes[0] = prefix | 27;
    bytes.writeBigUInt64BE(argument, 1);
    this.chunks.push(bytes);
  }
}

function toNumber(value: bigint): number | bigint {
  if (value <= MAX_SAFE_INTEGER && value >= -MAX_SAFE_INTEGER) {
    return Number(value);
  }
  return value;
}

class CborReader {
  readonly bytes: Uint8Array;
  readonly view: DataView;
  offset = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  readValue(): unknown {
    const initial = this.readByte();
    const major = initial >> 5;
    const additional = initial & 0x1f;

    switch (major) {
      case 0:
        return toNumber(this.readArgument(additional));
      case 1:
        return toNumber(-1n - this.readArgument(additional));
      case 2: {
        const length = this.readLength(additional);
        const value = this.bytes.subarray(this.offset, this.offset + length);
        this.require(length);
        this.offset += length;
        return value;
      }
      case 3: {
        const length = this.readLength(additional);
        this.require(length);
        const value = Buffer.from(
          this.bytes.buffer,
          this.bytes.byteOffset + this.offset,
          length,
        ).toString("utf8");
        this.offset += length;
        return value;
      }
      case 4: {
        const length = this.readLength(additional);
        const value: unknown[] = [];
        for (let index = 0; index < length; index += 1) {
          value.push(this.readValue());
        }
        return value;
      }
      case 5: {
        const length = this.readLength(additional);
        const value: Record<string, unknown> = {};
        for (let index = 0; index < length; index += 1) {
          const key = this.readValue();
          if (typeof key !== "string") {
            throw new CborError("CBOR map keys must be strings");
          }
          value[key] = this.readValue();
        }
        return value;
      }
      case 6: {
        this.readArgument(additional);
        return this.readValue();
      }
      case 7:
        return this.readSimple(additional);
      default:
        throw new CborError(`unknown CBOR major type ${major}`);
    }
  }

  private readSimple(additional: number): unknown {
    if (additional === 20) return false;
    if (additional === 21) return true;
    if (additional === 22) return null;
    if (additional === 23) return undefined;
    if (additional === 25) {
      this.require(2);
      const value = this.view.getFloat16(this.offset);
      this.offset += 2;
      return value;
    }
    if (additional === 26) {
      this.require(4);
      const value = this.view.getFloat32(this.offset);
      this.offset += 4;
      return value;
    }
    if (additional === 27) {
      this.require(8);
      const value = this.view.getFloat64(this.offset);
      this.offset += 8;
      return value;
    }
    throw new CborError(`unsupported CBOR simple value ${additional}`);
  }

  private readLength(additional: number): number {
    const length = this.readArgument(additional);
    if (length > BigInt(MAX_UINT32)) {
      throw new CborError(`CBOR length ${length} exceeds the supported range`);
    }
    return Number(length);
  }

  private readArgument(additional: number): bigint {
    if (additional < 24) return BigInt(additional);
    if (additional === 24) {
      this.require(1);
      return BigInt(this.readByte());
    }
    if (additional === 25) {
      this.require(2);
      const value = this.view.getUint16(this.offset);
      this.offset += 2;
      return BigInt(value);
    }
    if (additional === 26) {
      this.require(4);
      const value = this.view.getUint32(this.offset);
      this.offset += 4;
      return BigInt(value);
    }
    if (additional === 27) {
      this.require(8);
      const value = this.view.getBigUint64(this.offset);
      this.offset += 8;
      return value;
    }
    if (additional === 31) {
      throw new CborError("indefinite-length CBOR is not supported");
    }
    throw new CborError(`unsupported CBOR additional information ${additional}`);
  }

  private readByte(): number {
    this.require(1);
    return this.bytes[this.offset++];
  }

  private require(length: number): void {
    if (this.offset + length > this.bytes.length) {
      throw new CborError(
        `truncated CBOR payload: need ${length} bytes at offset ${this.offset}, have ${
          this.bytes.length - this.offset
        }`,
      );
    }
  }
}
