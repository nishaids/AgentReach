import {z} from 'zod'
import {type Room,selected} from '../../apps/web/src/geometry'
const name=z.string().trim().min(1).max(80)
const ratio=z.number().min(0).max(1)
const capture=z.strictObject({pattern:z.literal('AR1'),session:z.string().min(1).max(64),device:z.string().min(1).max(100),contrast:ratio,detail:ratio,quality:z.literal('valid_with_limitations'),notes:z.string().min(1).max(500)})
export const Profile=z.strictObject({schemaVersion:z.literal(1),name,revisionId:name,createdAt:z.iso.datetime(),isDemo:z.boolean(),screenWidthM:z.number().min(1).max(12),distanceM:z.number().min(1).max(60),offsetM:z.number().min(-12).max(12),capture:capture.nullable()}).refine(p=>!p.isDemo||!p.capture)
export type Profile=z.infer<typeof Profile>
export function profileFor(r:Room,isDemo:boolean):Profile{
const {x,z}=selected(r)
return Profile.parse({schemaVersion:1,name:r.name,revisionId:crypto.randomUUID(),createdAt:new Date().toISOString(),isDemo,screenWidthM:r.screen,distanceM:z,offsetM:x,capture:null})}
