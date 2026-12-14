import assert from 'node:assert/strict';
import { agreementCountries } from '../lib/agreement-countries';
import { agreementInputSchema, buildStudioAgreement } from '../lib/agreement-studio';

const base = {template:'beat',plan:'standard',contactEmail:'owner@example.test',partyA:'Producer Example',partyB:'Artist Example',partyAEmail:'producer@example.test',partyBEmail:'artist@example.test',partyAAddress:'Producer address, India',partyBAddress:'Artist address, Pakistan',workTitle:'Country fixture',date:'2026-12-15',licence:'non-exclusive',feeINR:0,territory:'Worldwide',termMonths:36,credit:'Produced by Example',deliverables:'WAV master and stems by the agreed delivery date',jurisdiction:'Pakistan',jurisdictionCountryCode:'PK',compositionShareA:50,masterShareA:50,source:'original',sourceDetails:'',authorizationNeeded:false,authorizationAttested:false,rightsAttested:true,adultConfirmed:true,serviceTermsAccepted:true,brief:''};
assert.equal(agreementCountries.length,249);
assert.equal(new Set(agreementCountries.map(country=>country.code)).size,249);
const parsed = agreementInputSchema.parse(base);
assert.equal(parsed.jurisdiction,'Pakistan');
const clause = buildStudioAgreement(parsed).clauses.find(clause=>clause.title==='Governing law and resolution')!;
assert.match(clause.body,/courts in Pakistan/);
assert.match(clause.body,/governed by Indian law/,'Court country does not silently alter the template governing law');
assert.equal(agreementInputSchema.safeParse({...base,jurisdiction:'Delhi'}).success,false,'A city cannot be submitted with a country selection');
assert.equal(agreementInputSchema.safeParse({...base,jurisdictionCountryCode:'ZZ'}).success,false);
assert.equal(agreementInputSchema.safeParse({...base,jurisdictionCountryCode:'IN',jurisdiction:'India'}).success,true);
assert.equal(agreementInputSchema.safeParse({...base,jurisdictionCountryCode:undefined,jurisdiction:'Delhi'}).success,true,'Saved legacy agreements remain readable');
console.log('PASS jurisdiction country options, supported codes, country-name matching, generated country clause and legacy agreement compatibility.');
