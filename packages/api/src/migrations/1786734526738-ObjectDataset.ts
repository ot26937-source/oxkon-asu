import { MigrationInterface, QueryRunner } from "typeorm";

export class ObjectDataset1786734526738 implements MigrationInterface {
    name = 'ObjectDataset1786734526738'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "object_datasets" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "buildingId" uuid NOT NULL, "version" integer NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'draft', "schemaVersion" character varying(16) NOT NULL, "data" jsonb NOT NULL, "provenance" jsonb NOT NULL, "basedOnVersion" integer, "createdBy" uuid, CONSTRAINT "PK_7cad41053bad2c4116b59ddcce0" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_438795be242f0086c7e77ec52a" ON "object_datasets" ("buildingId", "version") `);
        await queryRunner.query(`ALTER TABLE "extraction_results" ADD "reviewedPayload" jsonb`);
        await queryRunner.query(`ALTER TABLE "extraction_results" ADD "reviewComment" text`);
        await queryRunner.query(`ALTER TABLE "extraction_results" ADD "reviewedBy" uuid`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "extraction_results" DROP COLUMN "reviewedBy"`);
        await queryRunner.query(`ALTER TABLE "extraction_results" DROP COLUMN "reviewComment"`);
        await queryRunner.query(`ALTER TABLE "extraction_results" DROP COLUMN "reviewedPayload"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_438795be242f0086c7e77ec52a"`);
        await queryRunner.query(`DROP TABLE "object_datasets"`);
    }

}
