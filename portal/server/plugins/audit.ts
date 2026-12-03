import { auditRequestId } from '@gcs-ssc-portal-portail/audit'
import { setHeader } from 'h3'
import { defineNitroPlugin } from 'nitropack/runtime'
import { closeAccessLog } from '../database/audit'

export default defineNitroPlugin(nitro => {
  nitro.hooks.hook('request', event => { setHeader(event, 'X-Request-ID', auditRequestId(event)) })
  nitro.hooks.hookOnce('close', closeAccessLog)
})
