import {
  defineCustomElementGcdsHeader, defineCustomElementGcdsFooter,
  defineCustomElementGcdsLangToggle, defineCustomElementGcdsTopNav,
  defineCustomElementGcdsNavLink, defineCustomElementGcdsNavGroup,
  defineCustomElementGcdsContainer, defineCustomElementGcdsButton,
  defineCustomElementGcdsInput, defineCustomElementGcdsSelect,
  defineCustomElementGcdsTextarea, defineCustomElementGcdsRadios,
  defineCustomElementGcdsCheckboxes, defineCustomElementGcdsFieldset,
  defineCustomElementGcdsErrorSummary, defineCustomElementGcdsErrorMessage,
  defineCustomElementGcdsHeading, defineCustomElementGcdsText,
  defineCustomElementGcdsDetails, defineCustomElementGcdsNotice,
  defineCustomElementGcdsBreadcrumbs, defineCustomElementGcdsBreadcrumbsItem,
  defineCustomElementGcdsStepper, defineCustomElementGcdsFileUploader,
  defineCustomElementGcdsLink, defineCustomElementGcdsTable
} from '@gcds-core/components/dist/components/index.js'

export default defineNuxtPlugin(() => {
  for (const register of [
    defineCustomElementGcdsHeader, defineCustomElementGcdsFooter,
    defineCustomElementGcdsLangToggle, defineCustomElementGcdsTopNav,
    defineCustomElementGcdsNavLink, defineCustomElementGcdsNavGroup,
    defineCustomElementGcdsContainer, defineCustomElementGcdsButton,
    defineCustomElementGcdsInput, defineCustomElementGcdsSelect,
    defineCustomElementGcdsTextarea, defineCustomElementGcdsRadios,
    defineCustomElementGcdsCheckboxes, defineCustomElementGcdsFieldset,
    defineCustomElementGcdsErrorSummary, defineCustomElementGcdsErrorMessage,
    defineCustomElementGcdsHeading, defineCustomElementGcdsText,
    defineCustomElementGcdsDetails, defineCustomElementGcdsNotice,
    defineCustomElementGcdsBreadcrumbs, defineCustomElementGcdsBreadcrumbsItem,
    defineCustomElementGcdsStepper, defineCustomElementGcdsFileUploader,
    defineCustomElementGcdsLink, defineCustomElementGcdsTable
  ]) register()
})
