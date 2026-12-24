import assert from 'node:assert/strict';
import { earliestAvailableReleaseDate, nextAvailableReleaseDate, releaseDateRestriction, releaseFestivals, shiftReleaseCalendarDate, validReleaseCalendarDate } from '../lib/release-holidays';
import { distributionMetadataSchema, distributionEditSchema, distributionAmendmentSchema } from '../lib/validation';
import { parseServiceFields } from '../lib/distribution-services-contract';

for(const date of ['2026-12-20','2026-12-31','2027-01-01','2027-01-04','2027-12-20','2028-01-04'])assert.match(releaseDateRestriction(date)!,/New Year/);
assert.equal(releaseDateRestriction('2026-12-19'),null);assert.equal(releaseDateRestriction('2027-01-05'),null);
assert.equal(nextAvailableReleaseDate('2026-12-20'),'2027-01-05');
assert.equal(earliestAvailableReleaseDate(3,new Date('2026-12-24T00:00:00Z')),'2027-01-05');
assert.equal(earliestAvailableReleaseDate(20,new Date('2026-12-24T00:00:00Z')),'2027-01-17','Lead time must skip the overlapping Sankranti/Pongal closures');
assert.equal(earliestAvailableReleaseDate(3,new Date('2026-12-16T19:00:00Z')),'2027-01-05','India has already crossed midnight');
for(const [date] of releaseFestivals)for(const offset of [-1,0,1])assert.ok(releaseDateRestriction(shiftReleaseCalendarDate(date,offset)));
for(const date of ['2027-02-30','2027-13-01','2027-02-29','garbage','2027-3-23'])assert.equal(validReleaseCalendarDate(date),false);
assert.match(releaseDateRestriction('2028-03-01')!,/awaiting confirmation/);assert.equal(nextAvailableReleaseDate('2027-12-20'),'');
const metadata={artistName:'Fixture Artist',releaseTitle:'Holiday fixture',releaseType:'single',releaseDate:'2027-03-21',recordLabelName:'HYMN',primaryGenre:'Pop',secondaryGenre:'Pop',language:'English',territory:'Worldwide',releaseTiming:'schedule_release',platforms:['Spotify'],copyrightOwner:'Fixture Artist',publishingRights:'Fixture Artist',legal:{ownershipConfirmation:true,noInfringement:true,collaboratorsCredited:true,platformGuidelines:true,hymnNotLiable:true,termsAccepted:true,falseMetadataAcknowledged:true,fraudWarningAccepted:true},paymentModel:'subscription',plan:'yearly',artworkFileKey:'art',tracks:[{trackTitle:'Festival fixture',trackNumber:1,primaryArtist:'Fixture Artist',songwriters:'Fixture Artist',composers:'Fixture Artist',producers:'Fixture Artist',isCover:false,coverLicenseConfirmed:false,audioFileKey:'audio',duration:'3:00',explicitContent:false,dolbyAtmos:false,artistProfileIds:[1]}]};
assert.equal(distributionMetadataSchema.safeParse(metadata).success,true);
for(const date of ['2026-12-25','2027-03-22','2027-03-23','2027-03-24','2027-10-28','2027-10-29','2027-10-30','2028-03-01']){
 const blocked={...metadata,releaseDate:date};
 const parsed=distributionMetadataSchema.safeParse(blocked);assert.equal(parsed.success,false);
 assert.ok(!parsed.success&&parsed.error.issues.some(issue=>issue.path.join('.')==='releaseDate'));
 assert.equal(distributionEditSchema.safeParse({metadata:{...blocked,editReleaseId:1}}).success,false);
}
assert.equal(distributionAmendmentSchema.safeParse({metadata:{...metadata,releaseDate:'2026-12-25',editReleaseId:1}}).success,true,'A retained historical date must not prevent a metadata amendment');
assert.equal(distributionMetadataSchema.safeParse({...metadata,originalReleaseDate:'2026-12-25'}).success,true,'Original recording history is not a new release-date selection');
const video={video_title:'Fixture video',video_url:'https://cdn.example.com/master.mp4',thumbnail_url:'https://cdn.example.com/cover.jpg',audio_url:'https://cdn.example.com/master.mp3',metadata_language:'English',video_language:'English',genre:'Pop',subgenre:'Dance Pop',release_date:'2027-03-23',tags:'fixture',video_description:'Fixture video',c_line:'Fixture Artist',p_line:'Fixture Artist'};
assert.doesNotThrow(()=>parseServiceFields('ingest_video',{...video,release_date:'2027-03-21'}));
assert.throws(()=>parseServiceFields('ingest_video',video),/Holi/,'Video checkout must enforce the same festival restrictions');
console.log('PASS release holidays: inclusive annual break, all festival windows, India timezone, ASAP/lead-time skipping, unknown-year hold, direct API schemas and retained historical dates.');
