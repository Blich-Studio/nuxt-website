import type { Catalog } from '~/types/editorial'
export default defineEventHandler(event => editorialGateway<Catalog>(event, 'public-content'))
