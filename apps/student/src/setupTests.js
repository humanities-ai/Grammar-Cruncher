// Jest setup for gc-student. Runs before every test file.
//
// apiParser() picks its dev branch from REACT_APP_DEV_HARDSET or
// NODE_ENV === "development". Under Jest NODE_ENV is "test", so tests that care
// about dev URLs set REACT_APP_DEV_HARDSET themselves and restore it after.
