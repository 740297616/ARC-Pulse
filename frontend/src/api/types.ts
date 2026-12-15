import type { components } from './generated'

type Schemas = components['schemas']
export type Name = Schemas['Name']
export type Tier = Schemas['Tier']
export type Context = Schemas['Context']
export type Source = Schemas['Source']
export type Scheduled = Schemas['ScheduledEvent']
export type Schedule = Schemas['Schedule']
export type Detail = Schemas['Detail']
export type Meta = Schemas['Meta']
export type ApiErrorCode = Schemas['Error']['code']
export type Region = Schemas['Region']
export type Catalog = Schemas['Catalog']
export type Observation = Schemas['Observation']
export type HistoryPage = Schemas['History']
export type Statistics = Schemas['Statistics']
export interface Filters { map: string; condition: string; tier: string }
export type ArchiveQuery = Filters & { region: string; from: string; to: string }
