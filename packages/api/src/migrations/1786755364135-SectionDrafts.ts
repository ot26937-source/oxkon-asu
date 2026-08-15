import { MigrationInterface, QueryRunner } from "typeorm";

export class SectionDrafts1786755364135 implements MigrationInterface {
    name = 'SectionDrafts1786755364135'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "extraction_results" ADD "subjectKey" character varying(128)`);
        await queryRunner.query(`DROP INDEX "public"."IDX_003572711a2b596b499d8edcd1"`);
        await queryRunner.query(`ALTER TABLE "extraction_results" ALTER COLUMN "assetId" DROP NOT NULL`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_8799ea950d3696b7af78098265" ON "extraction_results" ("buildingId", "type", "subjectKey") `);
        await queryRunner.query(`CREATE INDEX "IDX_003572711a2b596b499d8edcd1" ON "extraction_results" ("assetId", "type") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_003572711a2b596b499d8edcd1"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_8799ea950d3696b7af78098265"`);
        await queryRunner.query(`ALTER TABLE "extraction_results" ALTER COLUMN "assetId" SET NOT NULL`);
        await queryRunner.query(`CREATE INDEX "IDX_003572711a2b596b499d8edcd1" ON "extraction_results" ("assetId", "type") `);
        await queryRunner.query(`ALTER TABLE "extraction_results" DROP COLUMN "subjectKey"`);
    }

}
