# PLACEHOLDER: Figo's templates

Every file in this folder is a copy of Yes Doc's template of the same name (`../yesdoc/`). They still carry Yesdoc Healthcare's name, address and phone.

Replace them with Figo's own templates before any Figo Candidate is sent a generated Form, Profile or Reference Form. Figo's manifest, the list of files it generates, is `generatedFiles` under `figo` in `src/config/companies.ts`. Update it in the same change. It can have more, fewer or different files than Yes Doc's.

Every template the list names must be in this folder, with exactly that name and letter case. The tests in `tests/company.generatedFiles.test.ts` check this.
