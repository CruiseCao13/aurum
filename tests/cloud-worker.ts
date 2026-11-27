// This entry point is bundled only by the isolated integration test.
import {createLocalJWKSet,type JSONWebKeySet} from 'jose';
import {createWorker,type Env} from '../src/server/worker.ts';

export default {
  fetch(request:Request,env:Env&{SYNTHETIC_JWKS:string;SYNTHETIC_TEST_RESET?:boolean}) {
    return createWorker(createLocalJWKSet(JSON.parse(env.SYNTHETIC_JWKS) as JSONWebKeySet),env.SYNTHETIC_TEST_RESET?env.APP_ORIGIN:undefined).fetch(request,env);
  }
};
