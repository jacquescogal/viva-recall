/**
 * Vitest setup: route Node's built-in fetch through HTTPS_PROXY when one is set.
 *
 * Tests run inside Electron's bundled Node, whose fetch ignores proxy env vars.
 * Behind a proxy (e.g. a cloud sandbox) the live marker tests would otherwise fail
 * with "fetch failed". EnvHttpProxyAgent honours NO_PROXY, so localhost (Laya) stays direct.
 * No proxy set (a normal laptop): this does nothing.
 */
import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici'

if (process.env.HTTPS_PROXY || process.env.https_proxy) {
  setGlobalDispatcher(new EnvHttpProxyAgent())
}
