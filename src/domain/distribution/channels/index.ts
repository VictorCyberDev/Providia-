import type { Channel, ChannelPayload, DistributableAsset } from "../types";
import { checkPayload } from "./check";
import { compileEmail } from "./email";
import { compileSocial } from "./social";
import { compileTelegram } from "./telegram";
import { compileWeb } from "./web";
import { compileWhatsApp } from "./whatsapp";

export { checkPayload, compileEmail, compileSocial, compileTelegram, compileWeb, compileWhatsApp };
export { UNSUBSCRIBE_PLACEHOLDER } from "./email";

const COMPILERS: Record<Channel, (a: DistributableAsset) => ChannelPayload> = {
  web: compileWeb, email: compileEmail, whatsapp: compileWhatsApp, telegram: compileTelegram, social: compileSocial,
};

/** Compile one channel and check it. A payload with violations is returned for inspection but must not be queued. */
export function compileChannel(channel: Channel, a: DistributableAsset): { payload: ChannelPayload; violations: string[] } {
  const payload = COMPILERS[channel](a);
  return { payload, violations: checkPayload(a, payload) };
}
