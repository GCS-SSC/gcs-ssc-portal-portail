import {
  defineCustomElementGcdsHeader, defineCustomElementGcdsFooter,
  defineCustomElementGcdsLangToggle, defineCustomElementGcdsTopNav,
  defineCustomElementGcdsNavLink, defineCustomElementGcdsContainer,
  defineCustomElementGcdsButton, defineCustomElementGcdsInput,
  defineCustomElementGcdsSelect, defineCustomElementGcdsTextarea,
  defineCustomElementGcdsFieldset, defineCustomElementGcdsErrorSummary,
  defineCustomElementGcdsErrorMessage, defineCustomElementGcdsNotice,
  defineCustomElementGcdsFileUploader
} from '@gcds-core/components/dist/components/index.js'

export default defineNuxtPlugin(() => {
  for (const register of [
    defineCustomElementGcdsHeader, defineCustomElementGcdsFooter,
    defineCustomElementGcdsLangToggle, defineCustomElementGcdsTopNav,
    defineCustomElementGcdsNavLink, defineCustomElementGcdsContainer,
    defineCustomElementGcdsButton, defineCustomElementGcdsInput,
    defineCustomElementGcdsSelect, defineCustomElementGcdsTextarea,
    defineCustomElementGcdsFieldset, defineCustomElementGcdsErrorSummary,
    defineCustomElementGcdsErrorMessage, defineCustomElementGcdsNotice,
    defineCustomElementGcdsFileUploader
  ]) register()
})
