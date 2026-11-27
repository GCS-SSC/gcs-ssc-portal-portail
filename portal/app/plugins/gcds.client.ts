import {
  defineCustomElementGcdsHeader,
  defineCustomElementGcdsBreadcrumbs,
  defineCustomElementGcdsBreadcrumbsItem,
  defineCustomElementGcdsFooter,
  defineCustomElementGcdsLangToggle,
  defineCustomElementGcdsTopNav,
  defineCustomElementGcdsNavLink,
  defineCustomElementGcdsContainer,
  defineCustomElementGcdsButton,
  defineCustomElementGcdsInput,
  defineCustomElementGcdsSelect,
  defineCustomElementGcdsTextarea,
  defineCustomElementGcdsFileUploader,
  defineCustomElementGcdsErrorMessage,
  defineCustomElementGcdsErrorSummary,
  defineCustomElementGcdsHeading,
  defineCustomElementGcdsText,
  defineCustomElementGcdsDetails,
  defineCustomElementGcdsNotice,
  defineCustomElementGcdsTable
} from '@gcds-core/components/dist/components/index.js'

export default defineNuxtPlugin(() => {
  for (const register of [
    defineCustomElementGcdsHeader,
    defineCustomElementGcdsBreadcrumbs,
    defineCustomElementGcdsBreadcrumbsItem,
    defineCustomElementGcdsFooter,
    defineCustomElementGcdsLangToggle,
    defineCustomElementGcdsTopNav,
    defineCustomElementGcdsNavLink,
    defineCustomElementGcdsContainer,
    defineCustomElementGcdsButton,
    defineCustomElementGcdsInput,
    defineCustomElementGcdsSelect,
    defineCustomElementGcdsTextarea,
    defineCustomElementGcdsFileUploader,
    defineCustomElementGcdsErrorMessage,
    defineCustomElementGcdsErrorSummary,
    defineCustomElementGcdsHeading,
    defineCustomElementGcdsText,
    defineCustomElementGcdsDetails,
    defineCustomElementGcdsNotice,
    defineCustomElementGcdsTable
  ]) register()
})
