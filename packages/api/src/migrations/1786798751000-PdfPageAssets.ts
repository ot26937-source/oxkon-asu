import { MigrationInterface, QueryRunner } from "typeorm";

export class PdfPageAssets1786798751000 implements MigrationInterface {
    name = 'PdfPageAssets1786798751000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "media_assets" ADD "pageNumber" integer`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "media_assets" DROP COLUMN "pageNumber"`);
    }

}
