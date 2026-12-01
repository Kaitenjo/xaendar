import type { ProviderRecord } from './provider-record.type';

/**
 * A provider as the injector keeps it in a list, its value type erased: a class, or an object holding its token and
 * every member it may hold, read without telling first which kind of provider it is.
 */
export type GivenProvider = (new () => unknown) | (ProviderRecord & Required<Pick<ProviderRecord, 'token'>>);
