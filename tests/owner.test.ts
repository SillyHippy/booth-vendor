import {test,expect} from 'bun:test'
import {applySetup,DEFAULT_BOOTH_SETTINGS as initial} from '../src/settings'
import {setupPage} from '../src/setup'
import {report} from '../src/owner-finance'
import {checkLinq} from '../src/linq'
function post(s:any,data:any){const fd=new FormData();for(const k in data)fd.append(k,data[k]);return applySetup(s,fd)}
test('gallery is opt-in, full form unchecks, partial preserves',()=>{
 expect(initial.galleryEnabled).toBe(false)
 const on=post(initial,{galleryEnabled:'1',rentDeducted:'1',booth_0_vendor:'V'})
 expect(post(on,{tagline:'New'}).galleryEnabled).toBe(true)
 const off=post(on,{profileForm:'1',booth_0_vendor:''})
 expect(off.galleryEnabled||off.rentDeducted).toBe(false); expect(off.booths[0].labelVendorCode).toBe('')
 expect(setupPage(on)).toContain('profileForm');expect(setupPage(on)).not.toContain('Send inquiries')
})
test('per-sale rounding agrees with seller ledger',()=>{
 const item={price_cents:5,booth_id:'a',cost_cents:0};expect(report([item,item] as any,[],{booths:[{id:'a',name:'Shop',commissionPercent:10}]},'2026-02').mallFeeCents).toBe(2)
})
test('unknown sender is not connected even on HTTP 200',async()=>{
 const r=await checkLinq({linqEnabled:true,linqPhone:'+15550000000',linqSender:'+15550001010',linqToken:'fixture'},async()=>Response.json({phone_numbers:[]}));expect(r.ok).toBe(false)
})
