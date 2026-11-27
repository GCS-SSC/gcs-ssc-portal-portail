<script setup lang="ts">
defineProps<{ editable?: boolean; plansOnly?: boolean }>()
const project = defineModel<{
  name: string; goal: string; partners: string; description: string; plans: string
  contacts: { id: number; name: string; email: string }[]
}>({ required: true })
const { locale } = usePortalLocale()
function t(en: string, fr: string) { return locale.value === 'fr' ? fr : en }
function addContact() {
  const id = Math.max(0, ...project.value.contacts.map(contact => contact.id)) + 1
  project.value.contacts.push({ id, name: '', email: '' })
}
function removeContact(id: number) {
  project.value.contacts = project.value.contacts.filter(contact => contact.id !== id)
}
</script>

<template>
  <section class="claim-section forecast-project">
    <template v-if="plansOnly">
      <h3>{{ t('Plans and financial outlook', 'Plans et perspectives financières') }}</h3>
      <gcds-textarea v-if="editable" class="claim-wide-field" :lang="locale" textarea-id="forecast-plans" name="forecast-plans" :label="t('Describe your plans', 'Décrivez vos plans')" :value.prop="project.plans" :maxlength="2000" :rows="5" validate-on="other" required @gcdsInput="project.plans = $event.detail" />
      <p v-else class="claim-prose">{{ project.plans }}</p>
    </template>
    <template v-else>
      <h3>{{ t('Project information', 'Renseignements sur le projet') }}</h3>
      <template v-if="editable">
        <gcds-input class="claim-wide-field" :lang="locale" input-id="forecast-project-name" name="project-name" :label="t('Project name', 'Nom du projet')" :value="project.name" required validate-on="other" @gcdsInput="project.name = $event.detail" />
        <gcds-textarea class="claim-wide-field" :lang="locale" textarea-id="forecast-goal" name="project-goal" :label="t('What will your project achieve?', 'Quels résultats votre projet vise-t-il?')" :value.prop="project.goal" :maxlength="2000" :rows="5" required validate-on="other" @gcdsInput="project.goal = $event.detail" />
        <gcds-select class="claim-select-field" :lang="locale" select-id="forecast-partners" name="project-partners" :label="t('Will you work with partners?', 'Travaillerez-vous avec des partenaires?')" :value="project.partners" required validate-on="other" @gcdsChange="project.partners = $event.detail">
          <option value="yes">{{ t('Yes', 'Oui') }}</option><option value="no">{{ t('No', 'Non') }}</option>
        </gcds-select>
        <gcds-textarea v-if="project.partners === 'yes'" class="claim-wide-field" :lang="locale" textarea-id="forecast-partnership" name="project-partnership" :label="t('Describe the partnership', 'Décrivez le partenariat')" :value.prop="project.description" :maxlength="2000" :rows="5" required validate-on="other" @gcdsInput="project.description = $event.detail" />
      </template>
      <dl v-else class="claim-facts">
        <dt>{{ t('Project name', 'Nom du projet') }}</dt><dd>{{ project.name }}</dd>
        <dt>{{ t('What will your project achieve?', 'Quels résultats votre projet vise-t-il?') }}</dt><dd>{{ project.goal }}</dd>
        <dt>{{ t('Will you work with partners?', 'Travaillerez-vous avec des partenaires?') }}</dt><dd>{{ project.partners === 'yes' ? t('Yes', 'Oui') : t('No', 'Non') }}</dd>
        <template v-if="project.partners === 'yes'"><dt>{{ t('Describe the partnership', 'Décrivez le partenariat') }}</dt><dd>{{ project.description }}</dd></template>
      </dl>
      <h3>{{ t('Project contacts', 'Personnes-ressources du projet') }}</h3>
      <p v-if="editable">{{ t('Add up to 5 project contacts.', 'Ajoutez jusqu’à cinq personnes-ressources.') }}</p>
      <section v-for="(contact, index) in project.contacts" :key="contact.id" class="claim-section">
        <h4>{{ t('Contact', 'Personne-ressource') }} {{ index + 1 }}</h4>
        <template v-if="editable">
          <gcds-input class="claim-wide-field" :lang="locale" :input-id="`contact-name-${contact.id}`" :name="`contact-name-${contact.id}`" :label="t('Full name', 'Nom complet')" :value="contact.name" required validate-on="other" @gcdsInput="contact.name = $event.detail" />
          <gcds-input class="claim-wide-field" :lang="locale" :input-id="`contact-email-${contact.id}`" :name="`contact-email-${contact.id}`" type="email" :label="t('Email address', 'Adresse courriel')" :value="contact.email" required validate-on="other" @gcdsInput="contact.email = $event.detail" />
          <gcds-button size="small" button-role="secondary" @gcdsClick="removeContact(contact.id)">{{ t('Remove contact', 'Retirer la personne-ressource') }} {{ index + 1 }}</gcds-button>
        </template>
        <p v-else>{{ contact.name }}<br>{{ contact.email }}</p>
      </section>
      <gcds-button v-if="editable && project.contacts.length < 5" size="small" button-role="secondary" @gcdsClick="addContact">{{ t('Add contact', 'Ajouter une personne-ressource') }}</gcds-button>
      <gcds-textarea v-if="editable" class="claim-wide-field" :lang="locale" textarea-id="forecast-plans" name="forecast-plans" :label="t('Describe your plans', 'Décrivez vos plans')" :value.prop="project.plans" :maxlength="2000" :rows="5" validate-on="other" required @gcdsInput="project.plans = $event.detail" />
    </template>
  </section>
</template>

<style scoped>
.forecast-project gcds-input, .forecast-project gcds-textarea, .forecast-project gcds-select { margin-block: .75rem; }
</style>
