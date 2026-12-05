import {connection} from 'next/server';
import {isFirstReleaseOfferAvailable} from './first-release-promotion';
/** Request-time lookup: an admin pause must not leave a cached free-offer banner. */
export async function publicFirstReleaseOfferAvailable(){
  await connection();
  return isFirstReleaseOfferAvailable().catch(()=>false);
}
