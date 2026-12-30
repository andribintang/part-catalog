CREATE DATABASE part_katalog;
CREATE DATABASE part_katalog_test;
CREATE DATABASE part_katalog_e2e_test;
CREATE USER 'pkh'@'%' IDENTIFIED BY 'dev-only';
GRANT ALL ON part_katalog.* TO 'pkh'@'%';
GRANT ALL ON part_katalog_test.* TO 'pkh'@'%';
GRANT ALL ON part_katalog_e2e_test.* TO 'pkh'@'%';
