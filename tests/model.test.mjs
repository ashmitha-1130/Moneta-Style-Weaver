import test from 'node:test'
import assert from 'node:assert/strict'
import {GET, POST} from '../app/api/model/route.js'
import {setTimeout as delay} from 'node:timers/promises'

const url='http://localhost/api/model'
const request=(headers={})=>new Request(url,{method:'POST',headers:{host:'localhost',...headers}})
const intent={'x-style-weaver':'run'}

test('rejects missing intent, opaque and mismatched origins', async ()=>{
  for(const headers of [{},{...intent,origin:'null'},{...intent,origin:'http://example.org'}]){
    assert.equal((await POST(request(headers))).status,403)
  }
})

test('prevents duplicate jobs and reports a missing interpreter', async ()=>{
  process.env.SW_PYTHON='nonexistent-style-weaver-interpreter'
  const first=POST(request(intent))
  assert.equal((await POST(request(intent))).status,409)
  assert.equal((await first).status,202)
  let status
  for(let i=0;i<100;i++){
    status=await (await GET(new Request(url))).json()
    if(status.status!=='running')break
    await delay(50)
  }
  assert.equal(status.status,'failed')
  assert.match(status.error,/SW_PYTHON/)
  assert.equal((await GET(new Request(url+'?download=1'))).status,404)
})
