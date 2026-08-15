import { MigrationInterface, QueryRunner } from "typeorm";

export class TzkTemplateSeed1786743576666 implements MigrationInterface {
    name = 'TzkTemplateSeed1786743576666'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "document_jobs" ADD "templateSha256" character varying(64)`);
        // Без строки реестра POST /documents по key "tzk" отдавал 404 на чистой установке.
        // id фиксирован, а ON CONFLICT сохраняет шаблон, заведённый руками до этой миграции.
        await queryRunner.query(`INSERT INTO "document_templates" ("id", "key", "name", "engine") VALUES ('01a00237-7395-704c-8c2c-849897e187e4', 'tzk', 'Техническое заключение по обследованию', 'docxtpl') ON CONFLICT ("key") DO NOTHING`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Удаляется только засеянная строка: шаблон, созданный руками, имеет другой id.
        await queryRunner.query(`DELETE FROM "document_templates" WHERE "id" = '01a00237-7395-704c-8c2c-849897e187e4'`);
        await queryRunner.query(`ALTER TABLE "document_jobs" DROP COLUMN "templateSha256"`);
    }

}
