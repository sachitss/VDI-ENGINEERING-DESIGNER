/** Stands in for the cipher packages of mdb-reader. Encrypted databases are refused, not decrypted. */
const refuse = (): never => { throw new Error('password'); };
export default Object.assign(refuse, { createDecipheriv: refuse });
