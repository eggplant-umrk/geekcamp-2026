import { z } from "zod";

/**
 * 画面でリンクにする URL。http と https だけを許す（javascript: や data: を通さない）。
 * z.url() だけでは javascript: や data: も通るため、こちらを使う。
 */
export const HttpUrlSchema = z.url({ protocol: /^https?$/ });
