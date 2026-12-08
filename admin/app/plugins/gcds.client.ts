import {
  defineCustomElementGcdsHeader, defineCustomElementGcdsFooter,
  defineCustomElementGcdsLangToggle, defineCustomElementGcdsTopNav,
  defineCustomElementGcdsNavLink, defineCustomElementGcdsNavGroup, defineCustomElementGcdsContainer,
  defineCustomElementGcdsButton, defineCustomElementGcdsInput,
  defineCustomElementGcdsSelect, defineCustomElementGcdsTextarea,
  defineCustomElementGcdsFieldset, defineCustomElementGcdsErrorSummary,
  defineCustomElementGcdsErrorMessage, defineCustomElementGcdsNotice,
  defineCustomElementGcdsHeading, defineCustomElementGcdsText, defineCustomElementGcdsDetails,
  defineCustomElementGcdsBreadcrumbs, defineCustomElementGcdsBreadcrumbsItem, defineCustomElementGcdsRadios, defineCustomElementGcdsCheckboxes, defineCustomElementGcdsDateInput,
  defineCustomElementGcdsFileUploader, defineCustomElementGcdsTable, defineCustomElementGcdsCard
} from '@gcds-core/components/dist/components/index.js'

export default defineNuxtPlugin(() => {
  for (const register of [
    defineCustomElementGcdsHeader, defineCustomElementGcdsFooter,
    defineCustomElementGcdsLangToggle, defineCustomElementGcdsTopNav,
    defineCustomElementGcdsNavLink, defineCustomElementGcdsNavGroup, defineCustomElementGcdsContainer,
    defineCustomElementGcdsButton, defineCustomElementGcdsInput,
    defineCustomElementGcdsSelect, defineCustomElementGcdsTextarea,
    defineCustomElementGcdsFieldset, defineCustomElementGcdsErrorSummary,
    defineCustomElementGcdsErrorMessage, defineCustomElementGcdsNotice,
    defineCustomElementGcdsHeading, defineCustomElementGcdsText, defineCustomElementGcdsDetails,
    defineCustomElementGcdsBreadcrumbs, defineCustomElementGcdsBreadcrumbsItem, defineCustomElementGcdsRadios, defineCustomElementGcdsCheckboxes, defineCustomElementGcdsDateInput,
    defineCustomElementGcdsFileUploader, defineCustomElementGcdsTable, defineCustomElementGcdsCard
  ]) register()
})
