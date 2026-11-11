-- min-code-schema: 0
-- gc-api schema v1 (docs/specs/gc-api design.md, "Data model"). Forward-only: a change is a new numbered file.
-- Every table and text column declares utf8mb4_0900_bin itself, so no database default can change a comparison
-- (R30). No triggers, routines, events or views (R28).

CREATE TABLE schema_migrations (
  `version` INT NOT NULL,
  `min_code_schema` INT NOT NULL DEFAULT 0,
  `applied_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE id_counters (
  `name` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `next` BIGINT NOT NULL,
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE words (
  `id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `seq` BIGINT NOT NULL AUTO_INCREMENT,
  `pos` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `spelling` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `spelling_lc` VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `data` JSON NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_words_seq` (`seq`),
  KEY `ix_words_spelling_lc` (`spelling_lc`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE courses (
  `id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `seq` BIGINT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_courses_seq` (`seq`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE modules (
  `id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `seq` BIGINT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `course_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_modules_seq` (`seq`),
  KEY `ix_modules_course` (`course_id`),
  CONSTRAINT `fk_modules_course` FOREIGN KEY (`course_id`) REFERENCES courses (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE sections (
  `id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `seq` BIGINT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `course_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sections_seq` (`seq`),
  KEY `ix_sections_course` (`course_id`),
  CONSTRAINT `fk_sections_course` FOREIGN KEY (`course_id`) REFERENCES courses (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE vocab_lists (
  `id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `seq` BIGINT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_vocab_lists_seq` (`seq`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE vocab_list_modules (
  `vocab_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `ord` INT NOT NULL,
  `module_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  PRIMARY KEY (`vocab_id`, `ord`),
  UNIQUE KEY `uq_vocab_list_modules_pair` (`vocab_id`, `module_id`),
  KEY `ix_vocab_list_modules_module` (`module_id`),
  CONSTRAINT `fk_vlm_vocab` FOREIGN KEY (`vocab_id`) REFERENCES vocab_lists (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_vlm_module` FOREIGN KEY (`module_id`) REFERENCES modules (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE vocab_entries (
  `vocab_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `basket` ENUM('noun','verb','modifier') CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `ord` INT NOT NULL,
  `word_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `pos` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  PRIMARY KEY (`vocab_id`, `basket`, `ord`),
  KEY `ix_vocab_entries_word` (`word_id`),
  CONSTRAINT `fk_ve_vocab` FOREIGN KEY (`vocab_id`) REFERENCES vocab_lists (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ve_word` FOREIGN KEY (`word_id`) REFERENCES words (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE assignments (
  `id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `seq` BIGINT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `type` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `grade` JSON NULL,
  `published` TINYINT NOT NULL DEFAULT 0,
  `start` BIGINT NULL,
  `due` BIGINT NULL,
  `vocab_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `module_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `section_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `directions` JSON NULL,
  `passage` JSON NULL,
  `recycle` TINYINT NOT NULL DEFAULT 0,
  `recycleorder` VARCHAR(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NULL,
  `recyclenoun` SMALLINT NULL,
  `recycleverb` SMALLINT NULL,
  `recyclemodifier` SMALLINT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_assignments_seq` (`seq`),
  KEY `ix_assignments_vocab` (`vocab_id`),
  KEY `ix_assignments_module` (`module_id`),
  KEY `ix_assignments_section` (`section_id`),
  CONSTRAINT `fk_assignments_vocab` FOREIGN KEY (`vocab_id`) REFERENCES vocab_lists (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_assignments_module` FOREIGN KEY (`module_id`) REFERENCES modules (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_assignments_section` FOREIGN KEY (`section_id`) REFERENCES sections (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE assignment_positions (
  `assignment_id` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `ord` INT NOT NULL,
  `description` TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `punctuation` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  `mapping` VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin NOT NULL,
  PRIMARY KEY (`assignment_id`, `ord`),
  CONSTRAINT `fk_ap_assignment` FOREIGN KEY (`assignment_id`) REFERENCES assignments (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
