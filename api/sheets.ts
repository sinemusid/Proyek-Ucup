import {
  type AuthHttpRequest,
  type AuthHttpResponse,
} from './_lib/authHttp.js';
import { handleSheetsProxyRequest } from './_lib/sheetsProxy.js';

export default async function handler(req: AuthHttpRequest, res: AuthHttpResponse) {
  await handleSheetsProxyRequest(req, res);
}
