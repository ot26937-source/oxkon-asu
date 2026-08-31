import { MigrationInterface, QueryRunner } from "typeorm";

export class Organizations1787826310538 implements MigrationInterface {
    name = 'Organizations1787826310538'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "organizations" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "nameFull" character varying(255) NOT NULL, "shortName" character varying(120), "inn" character varying(12), "ogrn" character varying(13), "kpp" character varying(9), "address" character varying(512), "phone" character varying(32), "email" character varying(320), "sroCertNumber" character varying(64), "sroCertDate" date, CONSTRAINT "PK_6b031fcd0863e3f6b44230163f9" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_28650637016c9d90c95e66a1dd" ON "organizations" ("nameFull") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_28650637016c9d90c95e66a1dd"`);
        await queryRunner.query(`DROP TABLE "organizations"`);
    }

}
