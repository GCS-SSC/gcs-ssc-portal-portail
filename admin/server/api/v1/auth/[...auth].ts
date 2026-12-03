import { defineEventHandler, toWebRequest } from 'h3'
import { getAuthRuntime } from '../../../auth/runtime'

export default defineEventHandler(event => getAuthRuntime().auth.handler(toWebRequest(event)))
