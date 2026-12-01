import assert from 'node:assert/strict';
import { allocateBulkBeatCashMinor, bulkBeatCreditLimit, applyCheckoutCredits, bulkRate, fundedBeatCartQuote, fundedBulkQuote, isBeatSinglePackage, studioBulkQuote } from '../lib/commerce-offers';
import { readWizardDraft } from '../lib/bundle-wizard';
import { createDistributionCheckoutQuote } from '../lib/distribution-pricing';
import { distributionOrderPriceMatches } from '../lib/distribution-order-price';
for(const count of Array.from({length:20},(_,i)=>i+1)) {
  for(const unit of [100,101,12000,99999,1234567]) {
    const beat=fundedBeatCartQuote(Array.from({length:count},()=>unit));
    assert.equal(beat.payableMinor+beat.discountMinor,unit*count);
    assert.equal(beat.sellerMinor,Math.ceil(unit*.7)*count);
    assert.ok(beat.retainedMinor>=beat.reserveMinor);
    const cash=beat.payableMinor-bulkBeatCreditLimit(beat)*100,parts=allocateBulkBeatCashMinor(cash,Array.from({length:count},()=>unit));
    assert.equal(parts.reduce((sum,part)=>sum+part.netMinor,0),cash);assert.equal(parts.reduce((sum,part)=>sum+part.sellerMinor,0),beat.sellerMinor);
    assert.ok(beat.payableMinor-bulkBeatCreditLimit(beat)*100 >= beat.sellerMinor+beat.reserveMinor+Math.ceil(beat.originalMinor*8/100));
    const studio=studioBulkQuote(unit/100,count);
    assert.equal(studio.payableMinor+studio.discountMinor,unit*count);
    assert.ok(studio.retainedMinor>=studio.reserveMinor);
    assert.equal(studio.sellerMinor,Math.ceil(unit*count*.8));
  }
}
for(const value of [0,-1,1.5,21,NaN,Infinity,Number.MAX_SAFE_INTEGER])assert.throws(()=>bulkRate('beat',value));
for(const amount of [0,-1,1.5,NaN,Infinity,100_000_001])assert.throws(()=>fundedBulkQuote('studio',amount,3));
assert.throws(()=>fundedBeatCartQuote([1,1,1]));
assert.deepEqual(applyCheckoutCredits(55660,1000),{credits:555,payableMinor:160});assert.deepEqual(applyCheckoutCredits(34200,500),{credits:342,payableMinor:0});assert.deepEqual(applyCheckoutCredits(101,1),{credits:0,payableMinor:101});
assert.equal(bulkRate('beat',3),5);assert.equal(bulkRate('beat',5),8);assert.equal(bulkRate('beat',10),10);
assert.equal(bulkRate('studio',3),3);assert.equal(bulkRate('studio',5),4);assert.equal(bulkRate('studio',10),5);
const base={releaseId:1,reviewMetadataHash:'frozen',trackCount:1,releaseType:'single',platforms:['Spotify'],youtubeContentIdEnabled:false,firstReleaseOffer:false,useHymnCredits:false,availableCredits:0};
assert.equal(createDistributionCheckoutQuote(base).payable,99);
for(const platforms of [['Spotify'],['Spotify','Instagram / Facebook']])for(const credits of [0,1,99,120,200]) {
  const quote=createDistributionCheckoutQuote({...base,beatSinglePackage:true,platforms,useHymnCredits:true,availableCredits:credits});
  assert.equal(quote.basePrice,120);assert.equal(quote.subtotal,platforms.length===1?120:170);
  assert.equal(quote.creditsUsed+quote.payable,quote.subtotal);
  assert.ok(distributionOrderPriceMatches({amount:quote.payable,creditsUsed:quote.creditsUsed,expectedAmount:quote.subtotal,currency:'INR',subscriptionEntitlement:false}));
  assert.ok(!distributionOrderPriceMatches({amount:quote.payable+1,creditsUsed:quote.creditsUsed,expectedAmount:quote.subtotal,currency:'INR',subscriptionEntitlement:false}));
}
assert.equal(createDistributionCheckoutQuote({...base,beatSinglePackage:true,firstReleaseOffer:true}).payable,0);
assert.throws(()=>createDistributionCheckoutQuote({...base,beatSinglePackage:true,trackCount:2}));
assert.throws(()=>createDistributionCheckoutQuote({...base,beatSinglePackage:true,releaseType:'album'}));
assert.equal(isBeatSinglePackage({selected:true,validPurchase:false,trackCount:1,releaseType:'single',firstReleaseOffer:false}),false);
const parsed=readWizardDraft(JSON.stringify({services:['beat','unknown','beat'],quantity:0,budget:-1,beats:[{beatId:1,licenseType:'mp3'},{beatId:1,licenseType:'wav'},{beatId:-1,licenseType:'mp3'},{beatId:2,licenseType:'exclusive'}],engineerId:123}));
assert.deepEqual(parsed.services,['beat']);assert.equal(parsed.quantity,1);assert.equal(parsed.budget,0);assert.deepEqual(parsed.beats,[{beatId:1,licenseType:'mp3'}]);assert.equal(parsed.engineerId,'');
assert.deepEqual(readWizardDraft('broken').services,[]);
console.log('PASS offer matrix: every 1–20 quantity, price boundaries, per-item payout rounding, reserves, tier edges, ₹120 quotes/credits/add-ons, gift compatibility, tampering and stale wizard drafts.');
