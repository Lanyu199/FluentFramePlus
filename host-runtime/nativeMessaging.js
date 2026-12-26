import { validateBrowserTrack } from "./shared/browserCaptions.js";
export const OUTBOUND_MAX_BODY_BYTES = 1024 * 1024;
export const INBOUND_MAX_BODY_BYTES = 64 * 1024 * 1024;
export function encodeNativeMessage(message) {
    const body = Buffer.from(JSON.stringify(message), "utf8");
    if (body.length > OUTBOUND_MAX_BODY_BYTES) {
        throw new Error("Native message exceeds outbound size limit");
    }
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length, 0);
    return Buffer.concat([header, body]);
}
export function decodeNativeMessage(buffer) {
    if (buffer.length < 4) {
        throw new Error("Native message buffer is missing length header");
    }
    const length = buffer.readUInt32LE(0);
    if (length > INBOUND_MAX_BODY_BYTES) {
        throw new Error("Native message exceeds inbound size limit");
    }
    if (buffer.length > 4 + length) {
        throw new Error("Native message has trailing bytes");
    }
    const body = buffer.subarray(4, 4 + length);
    if (body.length !== length) {
        throw new Error("Native message body length mismatch");
    }
    try {
        return JSON.parse(body.toString("utf8"));
    }
    catch (error) {
        throw new Error("Native message body is malformed JSON", { cause: error });
    }
}
export class NativeFrameReader {
    buffered = Buffer.alloc(0);
    iterator;
    constructor(stream) {
        this.iterator = stream[Symbol.asyncIterator]();
    }
    async readExact(length, errorMessage) {
        while (this.buffered.length < length) {
            const next = await this.iterator.next();
            if (next.done) {
                throw new Error(errorMessage);
            }
            this.buffered = Buffer.concat([this.buffered, toBuffer(next.value)]);
        }
        const result = this.buffered.subarray(0, length);
        this.buffered = this.buffered.subarray(length);
        return result;
    }
    hasBufferedBytes() {
        return this.buffered.length > 0;
    }
}
function toBuffer(chunk) {
    return Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
}
export async function readNativeMessage(stdin = process.stdin) {
    const reader = new NativeFrameReader(stdin);
    return readFrame(reader, true);
}
export async function readFrame(reader, strict = false) {
    const header = await reader.readExact(4, "Native message buffer is missing length header");
    const length = header.readUInt32LE(0);
    if (length > INBOUND_MAX_BODY_BYTES) {
        throw new Error("Native message exceeds inbound size limit");
    }
    const body = await reader.readExact(length, "Native message body length mismatch");
    if (strict && reader.hasBufferedBytes()) {
        throw new Error("Native message has trailing bytes");
    }
    try {
        return JSON.parse(body.toString("utf8"));
    }
    catch (error) {
        throw new Error("Native message body is malformed JSON", { cause: error });
    }
}
export function writeNativeMessage(message, stdout = process.stdout) {
    stdout.write(encodeNativeMessage(message));
}
// One outstanding request per interactive native connection. Never wait for
// the page on cache hits, older extension versions or background jobs.
export function browserCaptionChannel(signal, send, timeoutMs = 9500) {
    let pending;
    return {
        receive(value) { pending?.(value); },
        request(videoId) {
            return new Promise((resolve) => {
                if (signal.aborted || pending)
                    return resolve(undefined);
                const finish = (value) => {
                    pending = undefined;
                    clearTimeout(timer);
                    signal.removeEventListener("abort", cancel);
                    resolve(validateBrowserTrack(value, videoId));
                };
                const cancel = () => finish();
                const timer = setTimeout(cancel, timeoutMs);
                pending = finish;
                signal.addEventListener("abort", cancel, { once: true });
                send(videoId);
            });
        },
    };
}
