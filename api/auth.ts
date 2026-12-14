import {
  handleAuthHttpRequest,
  type AuthHttpRequest,
  type AuthHttpResponse,
} from './_lib/authHttp.js';

export default async function handler(req: AuthHttpRequest, res: AuthHttpResponse) {
  await handleAuthHttpRequest(req, res);
}
