"""Référentiels agronomiques : Categorie, Espece, Genotype, Site, Sol, Climat, Management"""
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from datetime import datetime
from app.database import Base


class Categorie(Base):
    __tablename__ = "categories"
    id_categorie = Column(Integer, primary_key=True)
    nom = Column(String(80), nullable=False)
    description = Column(String(255))


class Espece(Base):
    __tablename__ = "especes"
    id_espece = Column(Integer, primary_key=True)
    id_categorie = Column(Integer, ForeignKey("categories.id_categorie"), index=True)
    nom_commun = Column(String(80))
    nom_scientifique = Column(String(120))


class Genotype(Base):
    __tablename__ = "genotypes"
    id_genotype = Column(Integer, primary_key=True)
    id_espece = Column(Integer, ForeignKey("especes.id_espece"), index=True)
    nom_variete = Column(String(120))
    pays_origine = Column(String(80))
    cycle_theorique_jours = Column(Integer)
    rust_resistance = Column(Float)
    tolerance_secheresse = Column(Float)
    tolerance_chaleur = Column(Float)
    potentiel_rendement = Column(Float)


class Site(Base):
    __tablename__ = "sites"
    id_site = Column(Integer, primary_key=True)
    id_sol = Column(Integer, ForeignKey("sols.id_sol"))
    nom_site = Column(String(120))
    region = Column(String(80))
    pays = Column(String(80))
    latitude = Column(Float)
    longitude = Column(Float)
    altitude = Column(Integer)


class Sol(Base):
    __tablename__ = "sols"
    id_sol = Column(Integer, primary_key=True)
    type_sol = Column(String(80))
    texture = Column(String(40))
    classification = Column(String(80))
    fertilite = Column(String(40))
    ph = Column(Float)
    salinite = Column(Float)
    matiere_organique = Column(Float)
    azote = Column(Float)
    phosphore = Column(Integer)
    potassium = Column(Integer)


class Climat(Base):
    __tablename__ = "climats"
    id_climat = Column(Integer, primary_key=True)
    id_site = Column(Integer, ForeignKey("sites.id_site"), index=True)
    annee = Column(Integer, index=True)
    classe_climatique = Column(String(40))
    temperature_moy = Column(Float)
    temperature_min = Column(Float)
    temperature_max = Column(Float)
    precipitation_totale = Column(Float)
    humidite_moyenne = Column(Float)
    rayonnement_solaire = Column(Float)
    vent_moyen = Column(Float)
    score_aridite = Column(Float)


class Management(Base):
    __tablename__ = "managements"
    id_management = Column(Integer, primary_key=True)
    type_irrigation = Column(String(40))
    quantite_irrigation = Column(Integer)
    fertilisation_azote = Column(Integer)
    fertilisation_phosphore = Column(Integer)
    fertilisation_potassium = Column(Integer)
    type_traitement = Column(String(40))
    dose_traitement = Column(Float)
    frequence_irrigation = Column(Integer)
    nb_apports_azote = Column(Integer)
    systeme_culture = Column(String(60))
    niveau_intrant = Column(String(40))
